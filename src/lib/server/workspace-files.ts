import {
	linkSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	renameSync,
	rmdirSync,
	unlinkSync
} from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { publish, revision, RevisionConflict } from './file-revisions.js';
import { assertSidecarIdle, isSidecar, withFileLock } from './locks.js';
import { type openWorkspace, validEntryName } from './workspace.js';

export class FileOperationError extends Error {
	constructor(
		message: string,
		readonly status = 400
	) {
		super(message);
	}
}

const textLimit = 1024 * 1024;

function inspectLocks(path: string) {
	for (const entry of readdirSync(path, { withFileTypes: true })) {
		const child = join(path, entry.name);
		if (isSidecar(entry.name)) assertSidecarIdle(child);
		else if (entry.isDirectory()) inspectLocks(child);
	}
}

function moveWithoutReplacing(source: string, target: string, directory: boolean) {
	if (directory) {
		// Reserve the destination so another create cannot be overwritten by rename.
		mkdirSync(target);
		try {
			renameSync(source, target);
		} catch (error) {
			rmdirSync(target);
			throw error;
		}
	} else {
		linkSync(source, target);
		try {
			unlinkSync(source);
		} catch (error) {
			unlinkSync(target);
			throw error;
		}
	}
}

export function workspaceFiles(workspace: Awaited<ReturnType<typeof openWorkspace>>) {
	async function mutate(path: string, name?: string) {
		const source = await workspace.entry(path);
		const info = lstatSync(source);
		if (info.isFile()) {
			return withFileLock(source, () => {
				if (!lstatSync(source).isFile()) throw new RevisionConflict();
				move(source, false, name);
			});
		}
		if (info.isDirectory()) inspectLocks(source);
		else if (!info.isSymbolicLink()) throw new FileOperationError('Unsupported file type.');
		move(source, info.isDirectory(), name);
	}

	function move(source: string, directory: boolean, name?: string) {
		if (name !== undefined) {
			if (!validEntryName(name)) throw new FileOperationError('Enter a name without folders.');
			if (name !== basename(source))
				moveWithoutReplacing(source, join(dirname(source), name), directory);
			return;
		}

		const trash = join(workspace.root, '.typstdocs-trash');
		try {
			mkdirSync(trash, { mode: 0o700 });
		} catch (error) {
			if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
		}
		if (!lstatSync(trash).isDirectory())
			throw new FileOperationError('Cannot open workspace trash.');
		const destination = mkdtempSync(join(trash, 'deleted-'));
		try {
			renameSync(source, join(destination, basename(source)));
		} catch (error) {
			rmdirSync(destination);
			throw error;
		}
	}

	function allowSource(path: string) {
		if (/\.typdoc$/i.test(path)) throw new FileOperationError('Open this file as a manuscript.');
	}

	async function locateSource(path: string) {
		allowSource(path);
		const file = await workspace.locate(path);
		allowSource(file);
		const info = await lstat(file);
		if (!info.isFile()) throw new FileOperationError('Expected a text file.');
		if (info.size > textLimit)
			throw new FileOperationError('Text files are limited to 1 MiB.', 413);
		return file;
	}

	async function readSource(file: string) {
		const bytes = await readFile(file);
		if (bytes.length > textLimit)
			throw new FileOperationError('Text files are limited to 1 MiB.', 413);
		try {
			const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
			if (text.includes('\0')) throw new Error();
			return { text, revision: revision(bytes) };
		} catch {
			throw new FileOperationError('This file is not UTF-8 text.', 415);
		}
	}

	async function read(path: string) {
		return readSource(await locateSource(path));
	}

	async function create(path: string) {
		allowSource(path);
		await publish(await workspace.entry(path), Buffer.alloc(0));
	}

	async function save(path: string, text: string, expected: string) {
		const file = await locateSource(path);
		const bytes = Buffer.from(text);
		if (bytes.length > textLimit)
			throw new FileOperationError('Text files are limited to 1 MiB.', 413);
		if (text.includes('\0')) throw new FileOperationError('Expected UTF-8 text.');
		return withFileLock(file, async () => {
			if ((await locateSource(path)) !== file) throw new RevisionConflict();
			// Use the same format checks for direct API writes and browser edits.
			if ((await readSource(file)).revision !== expected) throw new RevisionConflict();
			await publish(file, bytes, expected);
			return { revision: revision(bytes) };
		});
	}

	return { mutate, read, create, save };
}
