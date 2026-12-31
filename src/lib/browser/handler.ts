import { createDocument } from '../document/defaults.js';
import {
	parseDocument,
	schemaVersion,
	serializeDocument,
	type TypDoc
} from '../document/schema.js';
import { otherVersion } from '../document/versions.js';
import {
	decodeText,
	decodeJson,
	encodeText,
	FileError,
	imageType,
	isBibPath,
	isInternal,
	isSearched,
	plainName
} from '../files.js';
import { beside, normalize, type Bytes } from '../paths.js';
import { formatReferences, listWorks, publish } from '../typst/publish.js';
import { zip } from '../typst/zip.js';
import { leaseExpired } from '../request.js';
import {
	acquire,
	anyLocked,
	assertHeld,
	isHeld,
	LeaseExpired,
	release,
	separateLocks
} from './locks.js';
import { folderStore } from './folder-store.js';
import * as browserStore from './store.js';
import { StoreError, type Storage } from './store.js';
import { compileTypst } from './typst.js';

let store: Storage = browserStore;

// Uses a folder of the device instead of the browser's storage.
export function useFolder(folder: FileSystemDirectoryHandle, id: string) {
	store = folderStore(folder, id);
	separateLocks(id);
}

type Fields = Record<string, unknown>;

function checkPath(path: unknown) {
	if (
		typeof path !== 'string' ||
		!path.split('/').every(plainName) ||
		path.startsWith('.typstdocs-')
	)
		throw new FileError('Invalid path.');
	return path;
}

async function readText(path: string) {
	const { bytes, revision } = await store.read(path);
	return { text: decodeText(bytes), revision };
}

async function saveText(path: string, text: unknown, expected: string) {
	return { revision: await store.replace(path, encodeText(text), expected) };
}

async function load(path: string) {
	const { bytes, revision } = await store.read(path);
	return { document: parseDocument(decodeJson(bytes)), revision };
}

async function edit(path: string, takeover: boolean) {
	// Reading first rejects a manuscript that cannot be opened.
	await load(path);
	const token = await acquire(path, takeover);
	try {
		return { ...(await load(path)), token };
	} catch (error) {
		if (token) release(token);
		throw error;
	}
}

function saveDocument(
	path: string,
	document: TypDoc,
	expected: string,
	token: string,
	keepOther: boolean
) {
	assertHeld(token);
	if (!isHeld(token, path)) throw new FileError('Document path changed.');
	return store.replace(
		path,
		browserStore.encode(serializeDocument(document)),
		expected,
		(previous) => {
			if (keepOther) return otherVersion(path);
			const { schemaVersion: stored } = JSON.parse(decodeJson(previous)) as {
				schemaVersion: number;
			};
			if (stored < schemaVersion) return path + '.v' + stored + '.' + crypto.randomUUID() + '.bak';
		}
	);
}

async function documentAction({
	action,
	path: given,
	token,
	revision,
	document,
	keepOther
}: Fields) {
	const path = checkPath(given);
	if (!path.endsWith('.typdoc')) throw new FileError('Expected a .typdoc file.');
	switch (action) {
		case 'create': {
			const created = createDocument();
			const file = await store.create(path, browserStore.encode(serializeDocument(created)));
			return { document: created, revision: file.revision };
		}
		case 'load':
			return load(path);
		case 'edit':
		case 'takeover':
			return edit(path, action === 'takeover');
		case 'renew':
			assertHeld(token as string);
			return {};
		case 'close':
			release(token as string);
			return {};
		case 'save':
			return {
				revision: await saveDocument(
					path,
					document as TypDoc,
					revision as string,
					token as string,
					keepOther === true
				)
			};
	}
	throw new FileError('Unknown action.');
}

// Finds the files whose path, after a slash, ends like this.
async function find(ending: string, folder = '.'): Promise<string[]> {
	const found: string[] = [];
	for (const { name, path, kind } of await store.list(folder)) {
		if (!isSearched(name)) continue;
		if (kind === 'directory') found.push(...(await find(ending, path)));
		else if (('/' + path).endsWith(ending)) found.push(path);
	}
	return found;
}

async function fileAction({ action, path: given, name, folder, text, revision, ending }: Fields) {
	if (action === 'find' && typeof ending === 'string') return find(ending);
	const path = checkPath(given);
	if (action === 'rename' || action === 'delete') {
		if (action === 'rename' && !(typeof name === 'string' && plainName(name)))
			throw new FileError('Enter a name without folders.');
		const target = folder === undefined || folder === '.' ? folder : checkPath(folder);
		if (target === path || (typeof target === 'string' && target.startsWith(path + '/')))
			throw new FileError('A folder cannot move into itself.');
		if (await anyLocked(await store.filesIn(path)))
			throw new FileError('An editor is using this file or folder. Close it and try again.', 409);
		await store.move(path, action === 'rename' ? (name as string) : undefined, target);
		return {};
	}
	if (/\.typdoc$/i.test(path)) throw new FileError('Open this file as a manuscript.');
	if (action === 'read') return readText(path);
	if (action === 'save') return saveText(path, text, revision as string);
	if (action !== 'create') throw new FileError('Unknown action.');
	await store.create(path, new Uint8Array());
	return {};
}

async function bibliographyAction({ action, path, bib, text, revision }: Fields) {
	if (!isBibPath(bib)) throw new FileError('Enter a relative .bib path.');
	const file = checkPath(beside(checkPath(path), bib));
	if (action === 'save') return saveText(file, text, revision as string);
	if (action === 'select')
		await store.create(file, new Uint8Array()).catch((error: unknown) => {
			if (!(error instanceof StoreError && error.code === 'exists')) throw error;
		});
	return readText(file);
}

// A file as it is, or a folder as an archive without the files of Git and Syncthing.
async function downloadEntry(path: string) {
	const files = (await store.filesIn(path)).filter(
		(file) => !file.slice(path.length).split('/').some(isInternal)
	);
	if (files.length === 1 && files[0] === path)
		return new Response((await store.read(path)).bytes, {
			headers: { 'Content-Type': 'application/octet-stream' }
		});
	const start = path.lastIndexOf('/') + 1;
	const contents = new Map<string, Bytes>();
	for (const file of files) contents.set(file.slice(start), (await store.read(file)).bytes);
	return new Response(await zip(contents), { headers: { 'Content-Type': 'application/zip' } });
}

async function readAsset(path: string) {
	return (await store.read(normalize(path))).bytes;
}

async function route(request: Request) {
	const { pathname, searchParams } = new URL(request.url);
	const path = searchParams.get('path') ?? '';
	const services = { read: readAsset, compile: compileTypst };
	const fields = async () => (await request.json()) as Fields;
	switch (request.method + ' ' + pathname) {
		case 'POST /api/publish':
			return publish(request, services);
		case 'GET /api/references':
			return listWorks(request, services);
		case 'POST /api/references':
			return formatReferences(request, services);
		case 'POST /api/document':
			return Response.json(await documentAction(await fields()));
		case 'POST /api/files':
			return Response.json(await fileAction(await fields()));
		case 'POST /api/bibliography':
			return Response.json(await bibliographyAction(await fields()));
		case 'GET /api/files':
			return Response.json(await store.list(path));
		case 'GET /api/image': {
			const type = imageType(path);
			if (!type) return new Response(null, { status: 415 });
			const headers = { 'Content-Type': type };
			return new Response(await readAsset(path), { headers });
		}
		// The local version accepts only images as uploads, and lacks the other three.
		case 'GET /api/download':
			return downloadEntry(checkPath(path));
		case 'GET /api/examples':
			return Response.json(await browserStore.unusedExamples());
		case 'POST /api/upload':
			await store.create(checkPath(path), new Uint8Array(await request.arrayBuffer()));
			return Response.json({});
		case 'GET /api/backup':
			return new Response(await zip(await browserStore.everything()));
	}
	return new Response(null, { status: 404 });
}

// Answers the requests that the server answers in the local version.
export async function handle(request: Request) {
	try {
		return await route(request);
	} catch (error) {
		const reply = (message: string, status: number) => new Response(message, { status });
		if (error instanceof FileError) return reply(error.message, error.status);
		if (error instanceof StoreError) {
			if (error.code === 'exists') return reply('That name already exists.', 409);
			if (error.code === 'missing') return reply('This file no longer exists.', 404);
			return reply('The file changed outside this tab. Your edits are still here.', 409);
		}
		if (error instanceof DOMException && error.name === 'NotAllowedError')
			return reply('Reload TypstDocs and allow it to edit the folder again.', 403);
		if (
			error instanceof DOMException &&
			error.name === 'QuotaExceededError' &&
			store !== browserStore
		)
			return reply('There is no space left on this device.', 507);
		if (error instanceof DOMException && error.name === 'QuotaExceededError')
			return reply("The browser's storage is full. Download your files, then delete some.", 507);
		if (error instanceof LeaseExpired) return reply(error.message, leaseExpired);
		return reply('Cannot access this file.', 400);
	}
}
