import { encode } from '../src/lib/browser/store.js';
import type { Bytes } from '../src/lib/paths.js';

export type Tree = Map<string, Tree | Bytes>;
// The names of files that cannot be written or removed.
export type Broken = { write?: string; remove?: string };

function failure(name: string) {
	return new DOMException(name, name);
}

// A folder with the limits of Android: no renaming, and no removal of folders with contents.
export function folder(
	name: string,
	tree: Tree,
	broken: () => Broken = () => ({})
): FileSystemDirectoryHandle {
	const file = (child: string) => ({
		kind: 'file',
		name: child,
		getFile: () => Promise.resolve(new Blob([tree.get(child) as Bytes])),
		createWritable() {
			let content: Bytes;
			return Promise.resolve({
				write(bytes: Bytes) {
					if (broken().write === child) return Promise.reject(failure('QuotaExceededError'));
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
		return value instanceof Map ? folder(child, value, broken) : file(child);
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
			if (broken().remove === child || (value instanceof Map && value.size))
				return Promise.reject(failure('InvalidModificationError'));
			tree.delete(child);
			return Promise.resolve();
		}
	} as unknown as FileSystemDirectoryHandle;
}

export function contents(tree: Tree, prefix = ''): Record<string, string> {
	return Object.assign(
		{},
		...[...tree].map(([name, value]) =>
			value instanceof Map
				? { [prefix + name + '/']: '', ...contents(value, prefix + name + '/') }
				: { [prefix + name]: new TextDecoder().decode(value) }
		)
	) as Record<string, string>;
}
