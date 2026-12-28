import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isSearched, plainName, sortEntries, type WorkspaceEntry } from '../files.js';
import { isSidecar } from './locks.js';

function reserved(name: string) {
	return name === '.typstdocs-trash' || isSidecar(name) || /^\.typstdocs-.*\.tmp$/u.test(name);
}

export function validEntryName(name: string) {
	return plainName(name) && !reserved(name);
}

// Reject both lexical escapes and links that resolve outside the workspace.
function within(root: string, target: string) {
	const path = relative(root, target);
	if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) {
		throw new Error('Path outside workspace.');
	}
	return path;
}

export async function openWorkspace(directory = process.env.TYPSTDOCS_WORKSPACE ?? process.cwd()) {
	const root = await realpath(directory);
	if (!(await lstat(root)).isDirectory()) throw new Error('Expected a workspace directory.');

	async function locate(path: string) {
		if (isAbsolute(path) || path.includes('\0')) throw new Error('Invalid workspace path.');
		const target = resolve(root, path);
		const local = within(root, target);
		if (local.split(sep).some(reserved)) throw new Error('Reserved workspace path.');
		const canonical = await realpath(target);
		const resolved = within(root, canonical);
		if (resolved.split(sep).some(reserved)) throw new Error('Reserved workspace path.');
		return canonical;
	}

	async function list(path = '.') {
		const directory = await locate(path);
		const entries: WorkspaceEntry[] = [];
		for (const item of await readdir(directory, { withFileTypes: true })) {
			if (reserved(item.name)) continue;
			const child = join(path, item.name);
			// Resolve only links. A dangling or inaccessible link must not break its siblings.
			let info;
			if (item.isSymbolicLink()) {
				try {
					info = await lstat(await locate(child));
				} catch {
					continue;
				}
			} else info = item;
			if (!info.isDirectory() && !info.isFile()) continue;
			entries.push({
				name: item.name,
				path: child,
				kind: info.isDirectory() ? 'directory' : 'file'
			});
		}
		return sortEntries(entries);
	}

	// Finds the files whose path, after a slash, ends like this. Does not follow links.
	async function find(ending: string, folder = ''): Promise<string[]> {
		const found: string[] = [];
		// A folder that cannot be read must not hide the others.
		const items = await readdir(join(root, folder), { withFileTypes: true }).catch(() => []);
		for (const item of items) {
			if (reserved(item.name) || !isSearched(item.name)) continue;
			const path = folder + item.name;
			if (item.isDirectory()) found.push(...(await find(ending, path + '/')));
			else if (item.isFile() && ('/' + path).endsWith(ending)) found.push(path);
		}
		return found;
	}

	async function metadata(path: string) {
		const info = await lstat(await locate(path));
		if (!info.isFile() && !info.isDirectory()) throw new Error('Unsupported workspace entry.');
		return {
			kind: info.isDirectory() ? 'directory' : 'file',
			size: info.size,
			modifiedMs: info.mtimeMs
		};
	}

	async function read(path: string) {
		const file = await locate(path);
		if (!(await lstat(file)).isFile()) throw new Error('Expected a regular file.');
		return readFile(file);
	}

	async function entry(path: string) {
		if (isAbsolute(path) || !validEntryName(basename(path))) throw new Error('Invalid file path.');
		const parent = await locate(dirname(path));
		return join(parent, basename(path));
	}

	return { root, list, find, metadata, read, locate, entry };
}
