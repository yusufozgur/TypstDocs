import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { vi } from 'vitest';
import {
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	rm,
	symlink,
	writeFile,
	stat,
	chmod
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect, onTestFinished } from 'vitest';
import { textOf } from '../../src/lib/document/linked-text.js';
import { documents } from '../../src/lib/server/documents.js';
import { RevisionConflict } from '../../src/lib/server/file-revisions.js';
import { openWorkspace } from '../../src/lib/server/workspace.js';

const path = 'papers/one.typdoc';
async function setup() {
	const base = await mkdtemp(join(tmpdir(), 'typstdocs-'));
	onTestFinished(() => rm(base, { recursive: true, force: true }));
	const root = join(base, 'workspace');
	const folder = join(root, 'papers');
	await mkdir(folder, { recursive: true });
	return { store: documents(await openWorkspace(root)), root, folder, file: join(root, path) };
}

test('creates and replaces a manuscript, preserving permissions and returning its disk revision', async () => {
	const { store, file, folder } = await setup();
	const blank = await store.create(path);
	const { token } = await store.edit(path);
	expect(await store.load(path)).toEqual(blank);
	await chmod(file, 0o640);
	blank.document.metadata.authors = [textOf('Işık λ')];
	const revision = await store.save(path, blank.document, blank.revision, token);
	expect(revision).not.toBe(blank.revision);
	expect(await store.load(path)).toEqual({ document: blank.document, revision });
	expect((await stat(file)).mode & 0o777).toBe(0o640);
	await store.close(token);
	expect(await readdir(folder)).toEqual(['one.typdoc']);
});

test('creation never clobbers existing files and failed saves leave no temporary files', async () => {
	const { store, file, folder } = await setup();
	await store.create(path);
	const { document, revision, token } = await store.edit(path);
	await writeFile(file, 'external edit');
	await expect(store.create(path)).rejects.toMatchObject({ code: 'EEXIST' });
	await expect(store.save(path, document, revision, token)).rejects.toBeInstanceOf(
		RevisionConflict
	);
	expect(await readFile(file, 'utf8')).toBe('external edit');
	await store.close(token);
	expect(await readdir(folder)).toEqual(['one.typdoc']);
});

test('only one competing change based on the same revision can succeed', async () => {
	const { store, root } = await setup();
	const other = documents(await openWorkspace(root));
	await store.create(path);
	const { document, revision, token } = await store.edit(path);
	const results = await Promise.allSettled(
		[store, other].map((s, i) => {
			const copy = structuredClone(document);
			copy.metadata.authors = [textOf(String(i))];
			return s.save(path, copy, revision, token);
		})
	);
	await store.close(token);
	expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
	expect(results.find((r) => r.status === 'rejected')?.reason).toBeInstanceOf(RevisionConflict);
	expect((await store.load(path)).document.metadata.authors[0]).toEqual(
		textOf(String(results.findIndex((r) => r.status === 'fulfilled')))
	);
});

test('rejects invalid changes and never recreates a deleted manuscript', async () => {
	const { store, file } = await setup();
	const original = await store.create(path);
	const { token } = await store.edit(path);
	const changed = structuredClone(original.document);
	changed.content.content = [];
	await expect(store.save(path, changed, original.revision, token)).rejects.toThrow();
	expect(await store.load(path)).toEqual(original);
	onTestFinished(() => store.close(token));
	await rm(file);
	await expect(store.save(path, original.document, original.revision, token)).rejects.toMatchObject(
		{
			code: 'ENOENT'
		}
	);
});

test('does not repair malformed, unsupported or invalid UTF-8 files on load', async () => {
	const { store, file } = await setup();
	for (const bytes of [Buffer.from('{'), Buffer.from('{"schemaVersion":2}'), Buffer.from([255])]) {
		await writeFile(file, bytes);
		await expect(store.load(path)).rejects.toThrow();
		expect(await readFile(file)).toEqual(bytes);
	}
});

test('rejects escaping paths and incorrect extensions', async () => {
	const { store, root } = await setup();
	await symlink('..', join(root, 'escape'), 'dir');
	for (const invalid of ['../a.typdoc', 'escape/a.typdoc', join(root, 'a.typdoc'), 'other.txt']) {
		await expect(store.create(invalid)).rejects.toThrow();
	}
});

test('takeover waits for pending writes and fences stale saves', async () => {
	const { store } = await setup();
	await store.create(path);
	const a = await store.edit(path);
	await expect(store.edit(path)).rejects.toThrow(/Another editor/);
	a.document.metadata.authors = [textOf('pending')];
	const saved = store.save(path, a.document, a.revision, a.token);
	const b = await store.edit(path, { takeover: true });
	expect(b.revision).toBe(await saved);
	expect(b.document.metadata.authors[0]).toEqual(textOf('pending'));
	await expect(store.save(path, a.document, b.revision, a.token)).rejects.toThrow(/expired/);
	await expect(store.close(a.token)).rejects.toThrow(/expired/);
	await store.renew(b.token);
	await store.close(b.token);
});

test('rejects a symbolic sidecar and leaves a replacement untouched', async () => {
	const { store, file, folder } = await setup();
	await store.create(path);
	const lock = join(folder, '.one.typdoc.lock');
	await symlink(file, lock);
	await expect(store.edit(path)).rejects.toThrow();
	await rm(lock);
	const a = await store.edit(path);
	await rm(lock);
	await writeFile(lock, '');
	await expect(store.renew(a.token)).rejects.toThrow(/expired/);
	await store.close(a.token);
	expect(await readdir(folder)).toContain('.one.typdoc.lock');
});

test.each(['SIGTERM', 'SIGKILL'] as const)(
	'another server excludes writers until %s',
	async (signal) => {
		const { store, file, folder } = await setup();
		await store.create(path);
		const owner = spawn(
			process.execPath,
			[
				'--input-type=module',
				'-e',
				`
 import {acquire} from './src/lib/server/locks.ts';
 await acquire(process.argv[1],false,async()=>({}));
 const keepAlive=setInterval(()=>{},1000);
 process.once('SIGTERM',()=>clearInterval(keepAlive));
 console.log('locked');
 `,
				file
			],
			{ stdio: ['ignore', 'pipe', 'inherit'] }
		);
		onTestFinished(() => {
			if (owner.exitCode === null && !owner.signalCode) owner.kill('SIGKILL');
		});
		const exit = once(owner, 'exit');
		expect(
			await Promise.race([once(owner.stdout, 'data').then(() => true), exit.then(() => false)])
		).toBe(true);
		await expect(store.edit(path, { takeover: true })).rejects.toThrow(/Another editor/);
		expect((await store.load(path)).document.schemaVersion).toBe(10);
		owner.kill(signal);
		await exit;
		expect((await readdir(folder)).includes('.one.typdoc.lock')).toBe(signal === 'SIGKILL');
		const next = await store.edit(path);
		await store.close(next.token);
		expect(await readdir(folder)).toEqual(['one.typdoc']);
	}
);

test('heartbeat renews ownership and an idle lease expires', async () => {
	const { store, folder } = await setup();
	await store.create(path);
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	try {
		const { token } = await store.edit(path);
		await vi.advanceTimersByTimeAsync(20000);
		await store.renew(token);
		await vi.advanceTimersByTimeAsync(20000);
		await expect(store.edit(path)).rejects.toThrow(/Another editor/);
		await vi.advanceTimersByTimeAsync(11000);
		await expect(store.renew(token)).rejects.toThrow(/expired/);
		expect(await readdir(folder)).toEqual(['one.typdoc']);
	} finally {
		vi.useRealTimers();
	}
});

test.each([1, 2, 3, 4])(
	'loads v%i in memory and backs up exact bytes before the first upgrade',
	async (version) => {
		const { store, file, folder } = await setup();
		const blank = await store.create(path);
		const old = JSON.stringify({
			...blank.document,
			schemaVersion: version,
			bibliographies: ['refs.bib'],
			metadata: {
				...blank.document.metadata,
				...(version < 4 ? { title: 'Existing title λ' } : {})
			}
		});
		await writeFile(file, old);
		const edit = await store.edit(path);
		expect(edit.document.schemaVersion).toBe(10);
		if (version < 4)
			expect(edit.document.content.content[0]).toEqual({
				type: 'title',
				content: [{ type: 'text', text: 'Existing title λ' }]
			});
		expect(edit.document.content.content.at(-1)).toEqual({
			type: 'bibliography',
			attrs: { files: ['refs.bib'] }
		});
		expect(edit.document.metadata).not.toHaveProperty('title');
		expect(await readFile(file, 'utf8')).toBe(old);
		await store.save(path, edit.document, edit.revision, edit.token);
		await store.close(edit.token);
		const backup = (await readdir(folder)).find((name) => name.endsWith('.bak'))!;
		expect(await readFile(join(folder, backup), 'utf8')).toBe(old);
	}
);
