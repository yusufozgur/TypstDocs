import { acquire, exclusive, fileFor, release, withLease } from './locks.js';
import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, open, readFile, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createDocument } from '../document/defaults.js';
import {
	parseDocument,
	schemaVersion,
	serializeDocument,
	type TypDoc
} from '../document/schema.js';
import type { openWorkspace } from './workspace.js';

function revision(bytes: Buffer) {
	return createHash('sha256').update(bytes).digest('hex');
}

export class RevisionConflict extends Error {
	constructor() {
		super('Document changed on disk. Reload before saving.');
	}
}

async function publish(file: string, bytes: Buffer, expected?: string) {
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
			const stored = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(previous)) as {
				schemaVersion: number;
			};
			if (stored.schemaVersion < schemaVersion) {
				await publish(file + '.v' + stored.schemaVersion + '.' + randomUUID() + '.bak', previous);
				if (revision(await readFile(file)) !== expected) throw new RevisionConflict();
			}
			await rename(temp, file);
			moved = true;
		}
	} finally {
		if (!moved) await unlink(temp);
	}
}

export function documents(workspace: Awaited<ReturnType<typeof openWorkspace>>) {
	async function existing(path: string) {
		if (!path.endsWith('.typdoc')) throw new Error('Expected a .typdoc file.');
		const file = await workspace.locate(path);
		if (!file.endsWith('.typdoc') || !(await lstat(file)).isFile())
			throw new Error('Expected a regular .typdoc file.');
		return file;
	}
	async function create(path: string) {
		if (!path.endsWith('.typdoc')) throw new Error('Expected a .typdoc file.');
		const file = join(await workspace.locate(dirname(path)), basename(path));
		const document = createDocument();
		const bytes = Buffer.from(serializeDocument(document));
		await exclusive(file, () => publish(file, bytes));
		return { document, revision: revision(bytes) };
	}
	async function snapshot(file: string) {
		const bytes = await readFile(file);
		const document = parseDocument(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
		return { document, revision: revision(bytes) };
	}
	async function save(path: string, document: TypDoc, expectedRevision: string, token: string) {
		if (!expectedRevision) throw new Error('A revision is required to save.');
		const bytes = Buffer.from(serializeDocument(document));
		const file = fileFor(token);
		await withLease(file, token, async () => {
			if ((await existing(path)) !== file) throw new Error('Document path changed.');
			await publish(file, bytes, expectedRevision);
		});
		return revision(bytes);
	}
	async function load(path: string) {
		return snapshot(await existing(path));
	}
	async function edit(path: string, { takeover = false } = {}) {
		const file = await existing(path);
		return acquire(file, takeover, () => snapshot(file));
	}
	async function renew(token: string) {
		return withLease(fileFor(token), token, () => {});
	}
	async function close(token: string) {
		return release(fileFor(token), token);
	}
	return { create, load, edit, renew, close, save };
}
