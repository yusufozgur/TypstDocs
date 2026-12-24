import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

export type WorkspaceEntry = {
	name: string;
	path: string;
	kind: 'directory' | 'file';
};

function isLock(name: string) {
	return name.startsWith('.') && /\.(typdoc|bib)\.lock$/i.test(name);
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
		if (local.split(sep).some(isLock)) throw new Error('Reserved lock path.');
		const canonical = await realpath(target);
		const resolved = within(root, canonical);
		if (resolved.split(sep).some(isLock)) throw new Error('Reserved lock path.');
		return canonical;
	}

	async function list(path = '.') {
		const directory = await locate(path);
		const entries: WorkspaceEntry[] = [];
		for (const item of await readdir(directory, { withFileTypes: true })) {
			if (isLock(item.name)) continue;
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
		return entries.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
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

	return { list, metadata, read, locate };
}
