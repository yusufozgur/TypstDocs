import { acquire, exclusive, fileFor, release, withLease } from './locks.js';
import { randomUUID } from 'node:crypto';
import { publish, revision } from './file-revisions.js';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createDocument } from '../document/defaults.js';
import {
	parseDocument,
	schemaVersion,
	serializeDocument,
	type TypDoc
} from '../document/schema.js';
import { otherVersion } from '../document/versions.js';
import type { openWorkspace } from './workspace.js';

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
	// The previous version can stay beside the new one, as a manuscript of its own.
	async function save(
		path: string,
		document: TypDoc,
		expectedRevision: string,
		token: string,
		keepOther = false
	) {
		if (!expectedRevision) throw new Error('A revision is required to save.');
		const bytes = Buffer.from(serializeDocument(document));
		const file = fileFor(token);
		await withLease(file, token, async () => {
			if ((await existing(path)) !== file) throw new Error('Document path changed.');
			await publish(file, bytes, expectedRevision, async (previous) => {
				if (keepOther) await publish(otherVersion(file), previous);
				const stored = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(previous)) as {
					schemaVersion: number;
				};
				if (stored.schemaVersion < schemaVersion) {
					await publish(file + '.v' + stored.schemaVersion + '.' + randomUUID() + '.bak', previous);
				}
			});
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
