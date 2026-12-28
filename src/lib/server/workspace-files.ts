import {
	linkSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	renameSync,
	rmdirSync,
	unlinkSync,
	type Stats
} from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import { checkSize, decodeText, encodeText, FileError, imageType } from '../files.js';
import { publish, revision, RevisionConflict } from './file-revisions.js';
import { assertSidecarIdle, isSidecar, withFileLock } from './locks.js';
import { type openWorkspace, validEntryName } from './workspace.js';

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
	// Finds the folder that receives an entry, and creates it if only the last part is missing.
	async function prepareFolder(source: string, path: string) {
		if (path !== '.') {
			const folder = await workspace.entry(path);
			if (folder === source || folder.startsWith(source + sep))
				throw new FileError('A folder cannot move into itself.');
			try {
				mkdirSync(folder);
				return { folder, created: true };
			} catch (error) {
				if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
			}
		}
		const folder = await workspace.locate(path);
		if (!lstatSync(folder).isDirectory()) throw new FileError('Expected a folder.');
		return { folder, created: false };
	}

	// Renames an entry, also into another folder. Without a name, moves it to the trash.
	async function mutate(path: string, name?: string, folder?: string) {
		if (name !== undefined && !validEntryName(name))
			throw new FileError('Enter a name without folders.');
		const source = await workspace.entry(path);
		const info = lstatSync(source);
		if (folder === undefined || name === undefined)
			return change(source, info, name && join(dirname(source), name));
		if (info.isSymbolicLink()) throw new FileError('Links cannot move to another folder.');
		const target = await prepareFolder(source, folder);
		try {
			await change(source, info, join(target.folder, name));
		} catch (error) {
			if (target.created) rmdirSync(target.folder);
			throw error;
		}
	}

	async function change(source: string, info: Stats, target?: string) {
		if (info.isFile()) {
			return withFileLock(source, () => {
				if (!lstatSync(source).isFile()) throw new RevisionConflict();
				move(source, false, target);
			});
		}
		if (info.isDirectory()) inspectLocks(source);
		else if (!info.isSymbolicLink()) throw new FileError('Unsupported file type.');
		move(source, info.isDirectory(), target);
	}

	function move(source: string, directory: boolean, target?: string) {
		if (target !== undefined) {
			if (target !== source) moveWithoutReplacing(source, target, directory);
			return;
		}

		const trash = join(workspace.root, '.typstdocs-trash');
		try {
			mkdirSync(trash, { mode: 0o700 });
		} catch (error) {
			if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
		}
		if (!lstatSync(trash).isDirectory()) throw new FileError('Cannot open workspace trash.');
		const destination = mkdtempSync(join(trash, 'deleted-'));
		try {
			renameSync(source, join(destination, basename(source)));
		} catch (error) {
			rmdirSync(destination);
			throw error;
		}
	}

	function allowSource(path: string) {
		if (/\.typdoc$/i.test(path)) throw new FileError('Open this file as a manuscript.');
	}

	async function locateSource(path: string) {
		allowSource(path);
		const file = await workspace.locate(path);
		allowSource(file);
		const info = await lstat(file);
		if (!info.isFile()) throw new FileError('Expected a text file.');
		checkSize(info.size);
		return file;
	}

	async function readSource(file: string) {
		const bytes = await readFile(file);
		return { text: decodeText(bytes), revision: revision(bytes) };
	}

	async function read(path: string) {
		return readSource(await locateSource(path));
	}

	async function create(path: string) {
		allowSource(path);
		await publish(await workspace.entry(path), Buffer.alloc(0));
	}

	async function addImage(path: string, bytes: ArrayBuffer) {
		if (!imageType(path)) throw new FileError('Expected an image.', 415);
		await publish(await workspace.entry(path), Buffer.from(bytes));
	}

	async function save(path: string, text: string, expected: string) {
		const file = await locateSource(path);
		const bytes = Buffer.from(encodeText(text));
		return withFileLock(file, async () => {
			if ((await locateSource(path)) !== file) throw new RevisionConflict();
			// Use the same format checks for direct API writes and browser edits.
			if ((await readSource(file)).revision !== expected) throw new RevisionConflict();
			await publish(file, bytes, expected);
			return { revision: revision(bytes) };
		});
	}

	return { mutate, read, create, addImage, save };
}
