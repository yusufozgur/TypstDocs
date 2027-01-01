import { isInternal, sortEntries, type WorkspaceEntry } from '../files.js';
import { dirname, type Bytes } from '../paths.js';
import { StoreError, toFile, trash, type Storage } from './store.js';

// Lock files of the local version, and files that Chrome writes while it saves.
const temporary = /^\..*\.lock$|\.crswap$/i;

function hidden(name: string) {
	return name === trash || isInternal(name) || temporary.test(name);
}

function named(error: unknown, ...names: string[]) {
	return error instanceof DOMException && names.includes(error.name);
}

// Reads and writes a folder of the device. Other programs, such as Syncthing, can change it at any
// time, so nothing is remembered between requests. Phones can neither rename files nor delete
// folders with their contents, so moving copies each file, checks the copy and deletes the original.
export function folderStore(root: FileSystemDirectoryHandle, id: string): Storage {
	// Runs changes one at a time, across tabs too.
	function exclusive<T>(action: () => Promise<T>) {
		return navigator.locks.request('typstdocs-folder:' + id, action) as Promise<T>;
	}

	async function open(path: string, create = false) {
		let folder = root;
		try {
			if (path !== '.')
				for (const name of path.split('/'))
					folder = await folder.getDirectoryHandle(name, { create });
		} catch (error) {
			if (named(error, 'NotFoundError')) throw new StoreError('missing');
			if (named(error, 'TypeMismatchError')) throw new StoreError(create ? 'exists' : 'missing');
			throw error;
		}
		return folder;
	}

	function nameOf(path: string) {
		return path.slice(path.lastIndexOf('/') + 1);
	}

	async function read(path: string) {
		const folder = await open(dirname(path));
		try {
			const file = await (await folder.getFileHandle(nameOf(path))).getFile();
			return await toFile(new Uint8Array(await file.arrayBuffer()));
		} catch (error) {
			if (named(error, 'NotFoundError', 'TypeMismatchError')) throw new StoreError('missing');
			throw error;
		}
	}

	async function write(handle: FileSystemFileHandle, bytes: Bytes) {
		// The browser replaces the file only when the stream closes.
		const stream = await handle.createWritable();
		try {
			await stream.write(bytes);
		} catch (error) {
			await stream.abort().catch(() => {});
			throw error;
		}
		await stream.close();
	}

	// Looks the file up again, because Android can store it under another name.
	async function check(path: string, revision: string) {
		if ((await read(path)).revision !== revision) throw new Error('The file was not saved.');
	}

	async function entries(folder: FileSystemDirectoryHandle) {
		const found: FileSystemHandle[] = [];
		for await (const entry of folder.values()) found.push(entry);
		return found;
	}

	async function add(path: string, bytes: Bytes) {
		const file = await toFile(bytes);
		const folder = await open(dirname(path), true);
		const name = nameOf(path);
		// Phones do not distinguish upper and lower case.
		const same = (entry: FileSystemHandle) => entry.name.toLowerCase() === name.toLowerCase();
		if ((await entries(folder)).some(same)) throw new StoreError('exists');
		const handle = await folder.getFileHandle(name, { create: true });
		try {
			await write(handle, bytes);
			await check(path, file.revision);
		} catch (error) {
			await folder.removeEntry(handle.name).catch(() => {});
			throw error;
		}
		return file;
	}

	// Lists everything inside a folder, with each folder before its contents.
	async function walk(path: string): Promise<WorkspaceEntry[]> {
		const found: WorkspaceEntry[] = [];
		for (const { name, kind } of await entries(await open(path))) {
			const child = path === '.' ? name : path + '/' + name;
			found.push({ name, path: child, kind });
			if (kind === 'directory') found.push(...(await walk(child)));
		}
		return found;
	}

	async function kindOf(path: string) {
		const name = nameOf(path);
		const entry = (await entries(await open(dirname(path)))).find((item) => item.name === name);
		if (!entry) throw new StoreError('missing');
		return entry.kind;
	}

	async function remove(path: string) {
		await (await open(dirname(path))).removeEntry(nameOf(path));
	}

	async function moveTo(path: string, target: string) {
		const directory = (await kindOf(path)) === 'directory';
		const inside = directory ? await walk(path) : [];
		const place = (item: string) => target + item.slice(path.length);
		const files = directory
			? inside.filter(({ kind }) => kind === 'file').map((item) => item.path)
			: [path];
		const folders = directory
			? [path, ...inside.filter(({ kind }) => kind === 'directory').map((item) => item.path)]
			: [];
		if (directory) {
			const siblings = await open(dirname(target), true).then(entries);
			if (siblings.some(({ name }) => name.toLowerCase() === nameOf(target).toLowerCase()))
				throw new StoreError('exists');
		}
		const revisions = new Map<string, string>();
		try {
			for (const folder of folders) await open(place(folder), true);
			for (const file of files) {
				const { bytes, revision } = await read(file);
				await add(place(file), bytes);
				revisions.set(file, revision);
			}
			// Another program may have changed a file since it was copied.
			for (const file of files)
				if ((await read(file)).revision !== revisions.get(file)) throw new StoreError('changed');
			if (files.length) await remove(files[0]);
		} catch (error) {
			// Deletes a copy only while its original is still there.
			for (const file of revisions.keys()) {
				const original = await read(file).catch(() => undefined);
				if (original) await remove(place(file)).catch(() => {});
			}
			for (const folder of folders.toReversed()) await remove(place(folder)).catch(() => {});
			throw error;
		}
		// From here on every file has its copy, so a file or folder that stays behind is harmless.
		for (const file of files.slice(1)) await remove(file).catch(() => {});
		for (const folder of folders.toReversed()) await remove(folder).catch(() => {});
	}

	return {
		read,
		create: (path, bytes) => exclusive(() => add(path, bytes)),
		replace: (path, bytes, expected, backup) =>
			exclusive(async () => {
				const file = await toFile(bytes);
				const previous = await read(path);
				if (previous.revision !== expected) throw new StoreError('changed');
				const copy = backup?.(previous.bytes);
				if (copy) await add(copy, previous.bytes);
				const folder = await open(dirname(path));
				await write(await folder.getFileHandle(nameOf(path)), bytes);
				await check(path, file.revision);
				return file.revision;
			}),
		async list(path) {
			const shown = (await entries(await open(path))).filter(({ name }) => !hidden(name));
			return sortEntries(
				shown.map(({ name, kind }) => {
					return { name, path: path === '.' ? name : path + '/' + name, kind };
				})
			);
		},
		async filesIn(path) {
			if ((await kindOf(path)) === 'file') return [path];
			return (await walk(path)).filter(({ kind }) => kind === 'file').map((item) => item.path);
		},
		move: (path, name, folder = dirname(path)) =>
			exclusive(async () => {
				const target =
					name === undefined
						? trash + '/' + crypto.randomUUID() + '/' + nameOf(path)
						: (folder === '.' ? '' : folder + '/') + name;
				if (target === path) return;
				if (target.toLowerCase() !== path.toLowerCase()) return moveTo(path, target);
				// Phones take both names for the same file, so a copy would overwrite the original.
				const between = target + '.' + crypto.randomUUID();
				await moveTo(path, between);
				await moveTo(between, target).catch(async (error: unknown) => {
					await moveTo(between, path);
					throw error;
				});
			})
	};
}
