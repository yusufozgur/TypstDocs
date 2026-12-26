// Workspace paths use forward slashes and are relative to the workspace, in every environment.
export type Bytes = Uint8Array<ArrayBuffer>;

export function normalize(path: string) {
	const parts: string[] = [];
	for (const part of path.split('/')) {
		if (part === '..' && parts.length && parts.at(-1) !== '..') parts.pop();
		else if (part && part !== '.') parts.push(part);
	}
	return parts.join('/') || '.';
}

export function dirname(path: string) {
	return path.slice(0, Math.max(0, path.lastIndexOf('/'))) || '.';
}

export function extname(path: string) {
	return /[^/](\.[^./]*)$/u.exec(path)?.[1] ?? '';
}

// The path that a manuscript stores for a file of the workspace.
export function relativeTo(manuscript: string, path: string) {
	const from = manuscript.split('/').slice(0, -1);
	const to = path.split('/');
	while (from.length && from[0] === to[0]) {
		from.shift();
		to.shift();
	}
	return '../'.repeat(from.length) + to.join('/');
}

// Resolves a path that a manuscript stores.
export function beside(manuscript: string, path: string) {
	return normalize(dirname(manuscript) + '/' + path);
}
