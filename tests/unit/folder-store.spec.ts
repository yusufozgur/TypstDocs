import { beforeEach, expect, test, vi } from 'vitest';
import { folderStore } from '../../src/lib/browser/folder-store.js';
import { encode } from '../../src/lib/browser/store.js';
import type { Bytes } from '../../src/lib/paths.js';

type Tree = Map<string, Tree | Bytes>;
// The names of files that cannot be written or removed.
let broken: { write?: string; remove?: string };

function failure(name: string) {
	return new DOMException(name, name);
}

// A folder with the limits of Android: no renaming, and no removal of folders with contents.
function folder(name: string, tree: Tree): FileSystemDirectoryHandle {
	const file = (child: string) => ({
		kind: 'file',
		name: child,
		getFile: () => Promise.resolve(new Blob([tree.get(child) as Bytes])),
		createWritable() {
			let content: Bytes;
			return Promise.resolve({
				write(bytes: Bytes) {
					if (broken.write === child) return Promise.reject(failure('QuotaExceededError'));
					content = bytes;
					return Promise.resolve();
				},
				abort: () => Promise.resolve(),
				close: () => Promise.resolve(void tree.set(child, content))
			});
		}
	});
	const entry = (child: string) => {
		const value = tree.get(child);
		return value instanceof Map ? folder(child, value) : file(child);
	};
	const get = (directory: boolean) => (child: string, options?: { create?: boolean }) => {
		if (!tree.has(child)) {
			if (!options?.create) return Promise.reject(failure('NotFoundError'));
			tree.set(child, directory ? new Map() : encode(''));
		}
		if (tree.get(child) instanceof Map !== directory)
			return Promise.reject(failure('TypeMismatchError'));
		return Promise.resolve(entry(child));
	};
	return {
		kind: 'directory',
		name,
		getDirectoryHandle: get(true),
		getFileHandle: get(false),
		async *values() {
			for (const child of [...tree.keys()]) yield await Promise.resolve(entry(child));
		},
		removeEntry(child: string) {
			const value = tree.get(child);
			if (!value) return Promise.reject(failure('NotFoundError'));
			if (broken.remove === child || (value instanceof Map && value.size))
				return Promise.reject(failure('InvalidModificationError'));
			tree.delete(child);
			return Promise.resolve();
		}
	} as unknown as FileSystemDirectoryHandle;
}

function contents(tree: Tree, prefix = ''): Record<string, string> {
	return Object.assign(
		{},
		...[...tree].map(([name, value]) =>
			value instanceof Map
				? { [prefix + name + '/']: '', ...contents(value, prefix + name + '/') }
				: { [prefix + name]: new TextDecoder().decode(value) }
		)
	) as Record<string, string>;
}

let tree: Tree;
let store: ReturnType<typeof folderStore>;
beforeEach(async () => {
	broken = {};
	tree = new Map();
	vi.stubGlobal('navigator', {
		locks: { request: (_: string, action: () => Promise<unknown>) => action() }
	});
	store = folderStore(folder('Thesis', tree), 'id');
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
