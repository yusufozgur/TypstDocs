import { beforeEach, expect, test, vi } from 'vitest';
import { folderStore } from '../../src/lib/browser/folder-store.js';
import { encode } from '../../src/lib/browser/store.js';
import { contents, folder, type Broken, type Tree } from '../fake-folder.js';

let broken: Broken;
let tree: Tree;
let store: ReturnType<typeof folderStore>;
beforeEach(async () => {
	broken = {};
	tree = new Map();
	vi.stubGlobal('navigator', {
		locks: { request: (_: string, action: () => Promise<unknown>) => action() }
	});
	store = folderStore(
		folder('Thesis', tree, () => broken),
		'id'
	);
	for (const path of ['a/one.txt', 'a/two.txt', 'a/deep/three.txt', 'paper.typdoc'])
		await store.create(path, encode(path));
	return () => vi.unstubAllGlobals();
});

test('moves folders with all their contents', async () => {
	const before = contents(tree);
	await store.move('a', 'a', 'b');
	expect(contents(tree)).toEqual({
		'b/': '',
		'b/a/': '',
		'b/a/one.txt': 'a/one.txt',
		'b/a/two.txt': 'a/two.txt',
		'b/a/deep/': '',
		'b/a/deep/three.txt': 'a/deep/three.txt',
		'paper.typdoc': 'paper.typdoc'
	});
	await store.move('b/a', 'a', '.');
	expect(contents(tree)).toEqual({ ...before, 'b/': '' });
	await store.move('a');
	expect((await store.list('.')).map(({ name }) => name)).toEqual(['b', 'paper.typdoc']);
	expect(Object.keys(contents(tree))).toContainEqual(
		expect.stringMatching(/^\.typstdocs-trash\/.*\/a\/deep\/three\.txt$/)
	);
});

test.each([{ write: 'three.txt' }, { remove: 'one.txt' }])(
	'keeps every original when moving fails: %o',
	async (problem) => {
		const before = contents(tree);
		broken = problem;
		await expect(store.move('a', 'moved')).rejects.toThrow();
		expect(contents(tree)).toMatchObject(before);
		broken = {};
		await expect(store.filesIn('a')).resolves.toHaveLength(3);
	}
);

test('never replaces another file, also when only the case differs', async () => {
	const before = contents(tree);
	for (const name of ['A', 'a', 'Paper.typdoc'])
		await expect(store.create(name, encode('new'))).rejects.toMatchObject({ code: 'exists' });
	await expect(store.move('a/one.txt', 'TWO.txt')).rejects.toMatchObject({ code: 'exists' });
	await expect(store.move('paper.typdoc', 'A')).rejects.toMatchObject({ code: 'exists' });
	expect(contents(tree)).toEqual(before);
});

test('changes only the case of a name', async () => {
	await store.move('paper.typdoc', 'Paper.typdoc');
	await store.move('a', 'A');
	expect(Object.keys(contents(tree)).sort()).toEqual([
		'A/',
		'A/deep/',
		'A/deep/three.txt',
		'A/one.txt',
		'A/two.txt',
		'Paper.typdoc'
	]);
	expect(contents(tree)['Paper.typdoc']).toBe('paper.typdoc');
	broken = { write: 'PAPER.typdoc' };
	await expect(store.move('Paper.typdoc', 'PAPER.typdoc')).rejects.toThrow();
	expect(contents(tree)).toMatchObject({ 'Paper.typdoc': 'paper.typdoc' });
});

test('saves only over the expected revision, and keeps the file when writing fails', async () => {
	const { revision } = await store.read('paper.typdoc');
	broken = { write: 'paper.typdoc' };
	await expect(store.replace('paper.typdoc', encode('new'), revision)).rejects.toThrow();
	expect((await store.read('paper.typdoc')).revision).toBe(revision);
	broken = {};
	const next = await store.replace('paper.typdoc', encode('new'), revision, () => 'old.bak');
	expect(contents(tree)).toMatchObject({ 'paper.typdoc': 'new', 'old.bak': 'paper.typdoc' });
	await expect(store.replace('paper.typdoc', encode('x'), revision)).rejects.toMatchObject({
		code: 'changed'
	});
	expect((await store.read('paper.typdoc')).revision).toBe(next);
	await expect(store.read('missing/file')).rejects.toMatchObject({ code: 'missing' });
});
