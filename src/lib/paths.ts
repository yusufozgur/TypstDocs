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

// Resolves a path that a manuscript stores.
export function beside(manuscript: string, path: string) {
	return normalize(dirname(manuscript) + '/' + path);
}
