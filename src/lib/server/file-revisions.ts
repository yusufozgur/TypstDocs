import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export function revision(bytes: Buffer) {
	return createHash('sha256').update(bytes).digest('hex');
}

export class RevisionConflict extends Error {
	constructor() {
		super('File changed on disk. Reload before saving.');
	}
}

export async function publish(
	file: string,
	bytes: Buffer,
	expected?: string,
	beforeReplace?: (previous: Buffer) => Promise<void>
) {
	const temp = join(dirname(file), '.typstdocs-' + randomUUID() + '.tmp');
	const handle = await open(temp, 'wx', 0o600);
	let moved = false;
	try {
		try {
			await handle.writeFile(bytes);
			if (expected !== undefined) {
				const info = await lstat(file);
				if (!info.isFile()) throw new Error('Expected a regular file.');
				await handle.chmod(info.mode & 0o777);
			}
			await handle.sync();
		} finally {
			await handle.close();
		}
		if (expected === undefined) {
			// A hard link publishes the complete file only if the name is still free.
			await link(temp, file);
		} else {
			const previous = await readFile(file);
			if (revision(previous) !== expected) throw new RevisionConflict();
			await beforeReplace?.(previous);
			if (beforeReplace && revision(await readFile(file)) !== expected)
				throw new RevisionConflict();
			await rename(temp, file);
			moved = true;
		}
	} finally {
		if (!moved) await unlink(temp);
	}
}
