import bib from '../../../example/sample.bib?raw';
import frog from '../../../example/frog.svg?raw';
import manuscript from '../../../example/example.typdoc?raw';
import type { WorkspaceEntry } from '../server/workspace.js';
import { dirname, type Bytes } from '../paths.js';

// Files live in IndexedDB, keyed by path. Folders exist while they contain files.
export type StoredFile = { bytes: Bytes; revision: string };

// The files of the workspace, in this browser or in a folder of the device.
export type Storage = {
	read: (path: string) => Promise<StoredFile>;
	create: (path: string, bytes: Bytes) => Promise<StoredFile>;
	replace: (
		path: string,
		bytes: Bytes,
		expected: string,
		backup?: (previous: Bytes) => string | undefined
	) => Promise<string>;
	list: (folder: string) => Promise<WorkspaceEntry[]>;
	filesIn: (path: string) => Promise<string[]>;
	move: (path: string, name?: string, folder?: string) => Promise<void>;
};

export class StoreError extends Error {
	constructor(readonly code: 'missing' | 'exists' | 'changed') {
		super(code);
	}
}

export const trash = '.typstdocs-trash';
const examples = { 'example.typdoc': manuscript, 'frog.svg': frog, 'sample.bib': bib };

export function encode(text: string) {
	return new TextEncoder().encode(text);
}

export async function toFile(bytes: Bytes): Promise<StoredFile> {
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
	const revision = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return { bytes, revision };
}

let connection: Promise<IDBDatabase> | undefined;

function open() {
	return (connection ??= (async () => {
		const files = await Promise.all(
			Object.entries(examples).map(
				async ([path, text]) => [path, await toFile(encode(text))] as const
			)
		);
		return new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('typstdocs-files', 1);
			request.onupgradeneeded = () => {
				const store = request.result.createObjectStore('files');
				for (const [path, file] of files) store.put(file, path);
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error ?? new Error('Storage failed'));
		});
	})().catch((error: unknown) => {
		connection = undefined;
		throw error;
	}));
}

function result<T>(request: IDBRequest<T>) {
	return new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Storage failed'));
	});
}

// Runs steps that all take effect, or none. They may only wait for the store's own requests.
async function transact<T>(
	mode: IDBTransactionMode,
	steps: (files: IDBObjectStore) => Promise<T>
): Promise<T> {
	const transaction = (await open()).transaction('files', mode, { durability: 'strict' });
	const finished = new Promise<void>((resolve, reject) => {
		transaction.oncomplete = () => resolve();
		transaction.onabort = () => reject(transaction.error ?? new Error('Storage failed'));
	});
	finished.catch(() => {});
	try {
		const value = await steps(transaction.objectStore('files'));
		await finished;
		return value;
	} catch (error) {
		try {
			transaction.abort();
		} catch {
			// The browser has already aborted it.
		}
		throw error;
	}
}

async function paths(files: IDBObjectStore) {
	return (await result(files.getAllKeys())) as string[];
}

// Fails if the path belongs to a file or folder, or lies inside a file.
async function assertFree(files: IDBObjectStore, path: string) {
	const taken = (other: string) =>
		other === path || other.startsWith(path + '/') || path.startsWith(other + '/');
	if ((await paths(files)).some(taken)) throw new StoreError('exists');
}

export function read(path: string) {
	return transact('readonly', async (files) => {
		const file = (await result(files.get(path))) as StoredFile | undefined;
		if (!file) throw new StoreError('missing');
		return file;
	});
}

export async function create(path: string, bytes: Bytes) {
	const file = await toFile(bytes);
	await transact('readwrite', async (files) => {
		await assertFree(files, path);
		await result(files.add(file, path));
	});
	return file;
}

// Replaces a file that still has the expected revision. The callback can name a copy to keep.
export async function replace(
	path: string,
	bytes: Bytes,
	expected: string,
	backup?: (previous: Bytes) => string | undefined
) {
	const file = await toFile(bytes);
	await transact('readwrite', async (files) => {
		const previous = (await result(files.get(path))) as StoredFile | undefined;
		if (!previous) throw new StoreError('missing');
		if (previous.revision !== expected) throw new StoreError('changed');
		const copy = backup?.(previous.bytes);
		if (copy) await result(files.add(previous, copy));
		await result(files.put(file, path));
	});
	return file.revision;
}

export async function list(folder: string) {
	const prefix = folder === '.' ? '' : folder + '/';
	const entries = new Map<string, WorkspaceEntry>();
	for (const path of await transact('readonly', paths)) {
		if (!path.startsWith(prefix) || path.startsWith(trash + '/')) continue;
		const [name, ...rest] = path.slice(prefix.length).split('/');
		entries.set(name, { name, path: prefix + name, kind: rest.length ? 'directory' : 'file' });
	}
	if (prefix && !entries.size) throw new StoreError('missing');
	return [...entries.values()].sort(
		(a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name)
	);
}

// The path itself, or the files in that folder.
export async function filesIn(path: string) {
	const inside = (file: string) => file === path || file.startsWith(path + '/');
	return (await transact('readonly', paths)).filter(inside);
}

// Renames a file or folder, also into another folder. Without a name, moves it to the trash.
export function move(path: string, name?: string, folder = dirname(path)) {
	const parent = dirname(path) === '.' ? '' : dirname(path) + '/';
	const target =
		name === undefined
			? trash + '/' + crypto.randomUUID() + '/' + path.slice(parent.length)
			: (folder === '.' ? '' : folder + '/') + name;
	return transact('readwrite', async (files) => {
		if (target === path) return;
		const inside = (file: string) => file === path || file.startsWith(path + '/');
		const moved = (await paths(files)).filter(inside);
		if (!moved.length) throw new StoreError('missing');
		await assertFree(files, target);
		for (const file of moved) {
			const content: unknown = await result(files.get(file));
			await result(files.add(content, target + file.slice(path.length)));
			await result(files.delete(file));
		}
	});
}

// The examples that the author can remove without losing work. The manuscript uses the others.
export async function unusedExamples() {
	const found: string[] = [];
	for (const [path, text] of Object.entries(examples)) {
		const original = await toFile(encode(text));
		const file = await transact(
			'readonly',
			(files) => result(files.get(path)) as Promise<StoredFile | undefined>
		);
		if (file?.revision === original.revision) found.push(path);
		else if (file && path.endsWith('.typdoc')) return [];
	}
	return found;
}

// Every file, including the trash.
export function everything() {
	return transact('readonly', async (files) => {
		const names = await paths(files);
		const contents = (await result(files.getAll())) as StoredFile[];
		return new Map(names.map((name, i) => [name, contents[i].bytes]));
	});
}
