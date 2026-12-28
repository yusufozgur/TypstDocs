// Rules for the files of a workspace. The server and the browser version both follow them.
import { extname, type Bytes } from './paths.js';

export type WorkspaceEntry = {
	name: string;
	path: string;
	kind: 'directory' | 'file';
};

// Refuses a request, with a message for the author.
export class FileError extends Error {
	constructor(
		message: string,
		readonly status = 400
	) {
		super(message);
	}
}

export const textLimit = 1024 * 1024;

const imageTypes = new Map([
	['.png', 'image/png'],
	['.jpg', 'image/jpeg'],
	['.jpeg', 'image/jpeg'],
	['.webp', 'image/webp'],
	['.gif', 'image/gif'],
	['.svg', 'image/svg+xml']
]);

export function imageType(path: string) {
	return imageTypes.get(extname(path).toLowerCase());
}

export function plainName(name: string) {
	return !!name && name !== '.' && name !== '..' && !/[\\/\0\r\n]/u.test(name);
}

// Folders and files that Git, Jujutsu and Syncthing keep for themselves.
const internal =
	/^(\.git|\.jj|\.stfolder.*|\.stversions|\.stignore|\.syncthing\..*\.tmp|~syncthing~.*\.tmp)$/;

export function isInternal(name: string) {
	return internal.test(name);
}

// Whether a search of the workspace includes an entry. Installed packages can hold thousands.
export function isSearched(name: string) {
	return name !== 'node_modules' && !isInternal(name);
}

export function isBibPath(path: unknown): path is string {
	return (
		typeof path === 'string' && /\.bib$/i.test(path) && !/^(?:[a-z]:|\/)|[\\\0\r\n]/i.test(path)
	);
}

// Folders first, then by name.
export function sortEntries(entries: WorkspaceEntry[]) {
	return entries.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

export function checkSize(size: number) {
	if (size > textLimit) throw new FileError('Text files are limited to 1 MiB.', 413);
}

// Decodes the JSON of a manuscript, without a byte order mark. Rejects bytes that are not UTF-8.
export function decodeJson(bytes: Uint8Array) {
	return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function decodeText(bytes: Uint8Array) {
	checkSize(bytes.length);
	try {
		// Keeps a byte order mark, so that saving does not remove it.
		const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
		if (!text.includes('\0')) return text;
	} catch {
		// Reported below.
	}
	throw new FileError('This file is not UTF-8 text.', 415);
}

// Accepts only text that decodeText can read again.
export function encodeText(text: unknown): Bytes {
	if (typeof text !== 'string' || text.includes('\0')) throw new FileError('Expected UTF-8 text.');
	const bytes = new TextEncoder().encode(text);
	checkSize(bytes.length);
	return bytes;
}
