import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { openWorkspace } from '../../src/lib/server/workspace.js';

import { workspaceFiles } from '../../src/lib/server/workspace-files.js';
import { acquire, release, withFileLock } from '../../src/lib/server/locks.js';
beforeEach(async () => {
	const base = await mkdtemp(join(tmpdir(), 'typstdocs-'));
	const root = join(base, 'paper');
	await mkdir(join(root, 'figures'), { recursive: true });
	await writeFile(join(root, 'article.typdoc'), '{}');
	await writeFile(join(root, '.article.typdoc.lock'), '');
	await writeFile(join(root, 'figures', 'a.png'), Buffer.from([0, 255]));
	await writeFile(join(base, 'paper-other'), 'outside');
	vi.stubEnv('TYPSTDOCS_WORKSPACE', root);
	return async () => {
		vi.unstubAllEnvs();
		await rm(base, { recursive: true, force: true });
	};
});

test('lists one directory at a time, folders first, without sidecars', async () => {
	const ws = await openWorkspace();
	expect(await ws.list()).toEqual([
		{ name: 'figures', path: 'figures', kind: 'directory' },
		{ name: 'article.typdoc', path: 'article.typdoc', kind: 'file' }
	]);
	expect(await ws.list('figures')).toEqual([
		{ name: 'a.png', path: join('figures', 'a.png'), kind: 'file' }
	]);
	await expect(ws.read('.article.typdoc.lock')).rejects.toThrow('Reserved');
});
test('reads binary files and reports metadata', async () => {
	const ws = await openWorkspace();
	expect(await ws.read('figures/a.png')).toEqual(Buffer.from([0, 255]));
	expect(await ws.metadata('figures/a.png')).toMatchObject({ kind: 'file', size: 2 });
	await expect(ws.read('figures')).rejects.toThrow('regular file');
	await expect(ws.read('missing')).rejects.toMatchObject({ code: 'ENOENT' });
});
test('rejects absolute paths and traversal including sibling prefix matches', async () => {
	const ws = await openWorkspace();
	await expect(ws.list(tmpdir())).rejects.toThrow('Invalid');
	await expect(ws.read('../paper-other')).rejects.toThrow('outside');
	await expect(ws.metadata('figures/../../paper-other')).rejects.toThrow('outside');
});
test('permits internal links and skips broken or escaping links', async () => {
	const root = process.env.TYPSTDOCS_WORKSPACE!;
	await symlink('figures', join(root, 'images'), 'dir');
	await symlink('..', join(root, 'outside'), 'dir');
	await symlink('missing', join(root, 'broken'));
	const ws = await openWorkspace();
	expect((await ws.list()).map((entry) => entry.name)).toEqual([
		'figures',
		'images',
		'article.typdoc'
	]);
	expect(await ws.read('images/a.png')).toEqual(Buffer.from([0, 255]));
	await expect(ws.read('outside/paper-other')).rejects.toThrow('outside');
	await expect(ws.list('outside')).rejects.toThrow('outside');
});

test('renames entries without replacing them and moves deleted folders to hidden trash', async () => {
	const ws = await openWorkspace();
	const files = workspaceFiles(ws);
	await files.create('figures/notes.typ');
	await files.create('figures/other.typ');
	await expect(files.mutate('figures/notes.typ', 'other.typ')).rejects.toMatchObject({
		code: 'EEXIST'
	});
	await expect(files.mutate('figures/notes.typ', '../escape.typ')).rejects.toThrow(
		'without folders'
	);
	await files.mutate('figures/notes.typ', 'renamed.typ');
	await expect(ws.read('figures/notes.typ')).rejects.toMatchObject({ code: 'ENOENT' });
	await expect(ws.read('figures/renamed.typ')).resolves.toEqual(Buffer.alloc(0));
	await files.mutate('figures/other.typ');
	await expect(ws.read('figures/other.typ')).rejects.toMatchObject({ code: 'ENOENT' });
	await files.mutate('figures', 'assets');
	await expect(ws.metadata('assets')).resolves.toMatchObject({ kind: 'directory' });
	await files.mutate('assets');
	expect((await ws.list()).map((entry) => entry.name)).toEqual(['article.typdoc']);
	const trash = join(ws.root, '.typstdocs-trash');
	const deleted = await Promise.all(
		(await readdir(trash)).map(async (item) => ({
			item,
			entries: await readdir(join(trash, item))
		}))
	);
	const folder = deleted.find(({ entries }) => entries.includes('assets'));
	const file = deleted.find(({ entries }) => entries.includes('other.typ'));
	expect(await readFile(join(trash, folder!.item, 'assets', 'a.png'))).toEqual(
		Buffer.from([0, 255])
	);
	expect(await readFile(join(trash, file!.item, 'other.typ'))).toEqual(Buffer.alloc(0));
	await expect(ws.list('.typstdocs-trash')).rejects.toThrow('Reserved');
	await expect(files.mutate('.')).rejects.toThrow('Invalid');
});

test('moves entries to other folders without replacing them', async () => {
	const ws = await openWorkspace();
	const files = workspaceFiles(ws);
	const names = async (path: string) => (await ws.list(path)).map((entry) => entry.name);
	await files.mutate('article.typdoc', 'article.typdoc', 'figures');
	expect(await names('.')).toEqual(['figures']);
	expect(await names('figures')).toEqual(['a.png', 'article.typdoc']);
	await files.mutate('figures/a.png', 'a.png', 'figures/plots');
	expect(await ws.read('figures/plots/a.png')).toEqual(Buffer.from([0, 255]));

	await files.create('a.png');
	const move = (path: string, folder: string) => files.mutate(path, path.split('/').at(-1), folder);
	await expect(move('a.png', 'figures/plots')).rejects.toMatchObject({ code: 'EEXIST' });
	expect(await ws.read('figures/plots/a.png')).toEqual(Buffer.from([0, 255]));
	await expect(move('figures', 'figures/plots')).rejects.toThrow('into itself');
	await expect(move('figures', 'figures/new')).rejects.toThrow('into itself');
	await expect(move('a.png', '../outside')).rejects.toThrow('outside');
	await expect(move('a.png', 'missing/new')).rejects.toMatchObject({ code: 'ENOENT' });
	await expect(move('a.png', '.typstdocs-trash')).rejects.toThrow('Invalid');
	await expect(move('a.png', 'figures/article.typdoc')).rejects.toThrow('Expected a folder');

	// A failed move leaves no new folder behind.
	const image = await ws.locate('a.png');
	const lease = await acquire(image, false, async () => Promise.resolve({}));
	try {
		await expect(move('a.png', 'later')).rejects.toThrow('editor holds');
	} finally {
		await release(image, lease.token);
	}
	expect(await names('.')).toEqual(['figures', 'a.png']);
	await move('figures/plots', '.');
	expect(await names('.')).toEqual(['figures', 'plots', 'a.png']);
});

test('protects workspace boundaries, text revisions and files locked by an editor', async () => {
	const ws = await openWorkspace();
	const files = workspaceFiles(ws);
	await symlink('..', join(ws.root, 'outside'), 'dir');
	await expect(files.create('outside/new.txt')).rejects.toThrow('outside');
	await expect(files.mutate('outside/paper-other')).rejects.toThrow('outside');
	await expect(files.read('figures/a.png')).rejects.toThrow('UTF-8');
	await expect(files.read('article.typdoc')).rejects.toThrow('manuscript');

	await files.create('figures/notes.txt');
	const snapshot = await files.read('figures/notes.txt');
	await files.save('figures/notes.txt', 'Saved', snapshot.revision);
	await expect(files.save('figures/notes.txt', 'Stale', snapshot.revision)).rejects.toThrow(
		'changed on disk'
	);
	expect((await files.read('figures/notes.txt')).text).toBe('Saved');
	const file = await ws.locate('figures/notes.txt');
	await withFileLock(file, async () => {
		await expect(files.mutate('figures')).rejects.toThrow('editor holds');
	});
	const manuscript = await ws.locate('article.typdoc');
	const lease = await acquire(manuscript, false, async () => Promise.resolve({}));
	try {
		await expect(files.mutate('article.typdoc', 'other.typdoc')).rejects.toThrow('editor holds');
	} finally {
		await release(manuscript, lease.token);
	}
});
