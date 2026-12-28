import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RequestHandler } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { handle, useFolder } from '../../src/lib/browser/handler.js';
import type { Snapshot } from '../../src/lib/components/editor/api.js';
import { textLimit } from '../../src/lib/files.js';
import * as bibliography from '../../src/routes/api/bibliography/+server.js';
import * as document from '../../src/routes/api/document/+server.js';
import * as files from '../../src/routes/api/files/+server.js';
import * as image from '../../src/routes/api/image/+server.js';
import * as upload from '../../src/routes/api/upload/+server.js';
import { folder } from '../fake-folder.js';

// The server and the browser version must answer the same requests in the same way.
type Send = (request: Request) => Promise<Response>;
type Text = { text: string; revision: string };

const routes: Record<string, Record<string, unknown>> = {
	bibliography,
	document,
	files,
	image,
	upload
};

const askServer: Send = async (request) => {
	const url = new URL(request.url);
	const handler = routes[url.pathname.replace('/api/', '')][request.method] as RequestHandler;
	return handler({ request, url } as Parameters<RequestHandler>[0]);
};

// Holds each lock until its callback ends, as a browser does.
function fakeLocks() {
	const held = new Set<string>();
	return {
		query: () => Promise.resolve({ held: [...held].map((name) => ({ name })) }),
		async request(name: string, ...rest: unknown[]) {
			if (name.startsWith('typstdocs-folder:')) return (rest.at(-1) as () => unknown)();
			held.add(name);
			try {
				return await (rest.at(-1) as () => unknown)();
			} finally {
				held.delete(name);
			}
		}
	};
}

let root = '';
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'typstdocs-'));
	vi.stubEnv('TYPSTDOCS_WORKSPACE', root);
	vi.stubGlobal('navigator', { locks: fakeLocks() });
	useFolder(folder('Thesis', new Map()), crypto.randomUUID());
});
afterEach(async () => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	await rm(root, { recursive: true, force: true });
});

describe.each([
	['server', askServer],
	['browser version', handle]
])('the %s', (_, send) => {
	const get = (path: string) => send(new Request('http://localhost/api/' + path));
	const post = (route: string, fields: Record<string, unknown>) =>
		send(
			new Request('http://localhost/api/' + route, { method: 'POST', body: JSON.stringify(fields) })
		);
	async function answer<T>(response: Promise<Response>) {
		const reply = await response;
		expect(reply.status, await reply.clone().text()).toBe(200);
		return (await reply.json()) as T;
	}
	const read = (path: string) => answer<Text>(post('files', { action: 'read', path }));
	async function store(path: string, text: string) {
		await answer(post('files', { action: 'create', path }));
		const { revision } = await read(path);
		return answer<Text>(post('files', { action: 'save', path, text, revision }));
	}

	test('saves text exactly, and only over the expected revision', async () => {
		const text = '\ufeffIşık λ\r\n';
		const { revision } = await store('notes.txt', text);
		expect(await read('notes.txt')).toEqual({ text, revision });
		const stale = await post('files', {
			action: 'save',
			path: 'notes.txt',
			text: 'x',
			revision: 'old'
		});
		expect(stale.status).toBe(409);
		expect((await read('notes.txt')).text).toBe(text);
	});

	test.each([
		['a\0b', 400],
		['a'.repeat(textLimit + 1), 413]
	])('refuses to save text that it could not open again (%#)', async (text, status) => {
		const { revision } = await store('notes.txt', 'before');
		const save = { action: 'save', path: 'notes.txt', text, revision };
		expect((await post('files', save)).status).toBe(status);
		expect((await read('notes.txt')).text).toBe('before');
	});

	test('never replaces a file, and refuses names that are not plain', async () => {
		await store('a.txt', 'a');
		await store('b.txt', 'b');
		expect((await post('files', { action: 'create', path: 'a.txt' })).status).toBe(409);
		const rename = { action: 'rename', path: 'a.txt' };
		expect((await post('files', { ...rename, name: 'b.txt' })).status).toBe(409);
		for (const name of ['', '..', 'x/y', 'x\\y', 'x\ny'])
			expect((await post('files', { ...rename, name })).status).toBe(400);
		for (const path of ['../a.txt', '/a.txt', 'paper.typdoc'])
			expect((await post('files', { action: 'read', path })).status).toBe(400);
		expect((await read('b.txt')).text).toBe('b');
	});

	test('lists folders first and hides the trash', async () => {
		await store('b.txt', 'b');
		await store('a.txt', 'a');
		await answer(post('files', { action: 'rename', path: 'b.txt', name: 'b.txt', folder: 'z' }));
		await answer(post('files', { action: 'delete', path: 'a.txt' }));
		expect(await answer(get('files?path=.'))).toEqual([
			{ name: 'z', path: 'z', kind: 'directory' }
		]);
	});

	test('keeps the byte order mark of a BibTeX file', async () => {
		await answer(post('document', { action: 'create', path: 'paper.typdoc' }));
		const bib = (fields: Record<string, unknown>) =>
			post('bibliography', { path: 'paper.typdoc', bib: 'refs.bib', ...fields });
		const { text: created, revision } = await answer<Text>(bib({ action: 'select' }));
		expect(created).toBe('');
		const text = '\ufeff@book{a,\n}';
		await answer(bib({ action: 'save', text, revision }));
		// Selecting a file that exists opens it.
		for (const action of ['open', 'select'])
			expect(await answer<Text>(bib({ action }))).toMatchObject({ text });
		expect((await bib({ action: 'save', text: 'x', revision })).status).toBe(409);
		for (const name of ['refs.txt', '/refs.bib', 'C:refs.bib', 'a\\refs.bib'])
			expect((await bib({ action: 'open', bib: name })).status).toBe(400);
	});

	test('opens a manuscript that starts with a byte order mark', async () => {
		const { document } = await answer<Snapshot>(
			post('document', { action: 'create', path: 'paper.typdoc' })
		);
		await store('copy.txt', '\ufeff' + JSON.stringify(document));
		await answer(post('files', { action: 'rename', path: 'copy.txt', name: 'copy.typdoc' }));
		const opened = await answer<Snapshot>(
			post('document', { action: 'load', path: 'copy.typdoc' })
		);
		expect(opened.document).toEqual(document);
	});

	test('gives one editor permission, and reports when it ends', async () => {
		const path = 'paper.typdoc';
		await answer(post('document', { action: 'create', path }));
		const edit = await answer<Snapshot>(post('document', { action: 'edit', path }));
		expect(edit.token).toBeTruthy();
		expect(await answer<Snapshot>(post('document', { action: 'edit', path }))).toEqual({
			document: edit.document,
			revision: edit.revision
		});
		expect((await post('files', { action: 'delete', path })).status).toBe(409);
		await answer(post('document', { ...edit, action: 'save', path }));
		const stale = await post('document', { ...edit, action: 'save', path, revision: 'old' });
		expect(stale.status).toBe(409);
		await answer(post('document', { action: 'close', path, token: edit.token }));
		expect((await post('document', { action: 'renew', path, token: edit.token })).status).toBe(423);
		expect((await post('document', { ...edit, action: 'save', path })).status).toBe(423);
	});

	test('stores images exactly, without replacing a file or leaving the workspace', async () => {
		const bytes = new Uint8Array([137, 80, 0, 255]);
		const add = (path: string, body = bytes) =>
			send(
				new Request('http://localhost/api/upload?path=' + encodeURIComponent(path), {
					method: 'POST',
					body
				})
			);
		await answer(add('a b.png'));
		expect((await add('a b.png', new Uint8Array([1]))).status).toBe(409);
		const stored = await get('image?path=a%20b.png');
		expect(new Uint8Array(await stored.arrayBuffer())).toEqual(bytes);
		for (const path of ['', '../a.png', '/a.png'])
			expect([400, 415]).toContain((await add(path)).status);
	});

	test('finds files by the end of their path, except in the trash and in packages', async () => {
		await store('a.txt', 'a');
		await store('ba.txt', 'b');
		for (const folder of ['x', 'node_modules', '.git']) {
			await store(folder + '.txt', 'c');
			const move = { action: 'rename', path: folder + '.txt', name: 'a.txt', folder };
			await answer(post('files', move));
		}
		await store('old.txt', 'd');
		await answer(post('files', { action: 'delete', path: 'old.txt' }));
		const find = (ending: string) =>
			answer<string[]>(post('files', { action: 'find', path: '.', ending }));
		expect((await find('/a.txt')).sort()).toEqual(['a.txt', 'x/a.txt']);
		expect((await find('.txt')).sort()).toEqual(['a.txt', 'ba.txt', 'x/a.txt']);
	});

	test('serves images by their type', async () => {
		await store('frog.SVG', '<svg/>');
		const response = await get('image?path=frog.SVG');
		expect(response.headers.get('content-type')).toBe('image/svg+xml');
		expect(await response.text()).toBe('<svg/>');
		expect((await get('image?path=notes.txt')).status).toBe(415);
	});
});
