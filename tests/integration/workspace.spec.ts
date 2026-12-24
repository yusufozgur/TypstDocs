import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { openWorkspace } from '../../src/lib/server/workspace.js';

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
