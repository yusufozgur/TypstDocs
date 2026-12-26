// TypeScript does not know these yet. Only Chromium has them.
type Access = { mode: 'readwrite' };
type Permission = (access: Access) => Promise<PermissionState>;
type Folder = FileSystemDirectoryHandle & {
	queryPermission: Permission;
	requestPermission: Permission;
};
type Picker = (options: Access & { id: string }) => Promise<Folder>;
type Known = { id: string; handle: Folder };

const access: Access = { mode: 'readwrite' };

// Browsers can keep a folder only in IndexedDB. The known folders keep their identifiers, which
// belong to their drafts and to the list of files that were open.
async function stored<T>(mode: IDBTransactionMode, step: (store: IDBObjectStore) => IDBRequest<T>) {
	const database = await new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('typstdocs-folders', 1);
		request.onupgradeneeded = () => request.result.createObjectStore('folders');
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Storage failed'));
	});
	try {
		return await new Promise<T>((resolve, reject) => {
			const transaction = database.transaction('folders', mode);
			const request = step(transaction.objectStore('folders'));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onabort = () => reject(transaction.error ?? new Error('Storage failed'));
		});
	} finally {
		database.close();
	}
}

// The folder of the device that replaces the browser's storage, if the author chose one.
class DeviceFolder {
	supported = $state(false);
	open = $state.raw<Known>();
	// The browser wants the author to allow access again.
	locked = $state.raw<Known>();
	#settle!: () => void;
	// Requests wait for this, so that they never reach the wrong files.
	readonly ready = new Promise<void>((resolve) => (this.#settle = resolve));

	async restore() {
		this.supported = 'showDirectoryPicker' in window;
		let known: Known | undefined;
		if (this.supported)
			known = await stored('readonly', (store) => store.get('current') as IDBRequest<Known>).catch(
				() => undefined
			);
		if (!known) return this.#settle();
		const state = await known.handle.queryPermission(access).catch(() => 'prompt');
		if (state === 'granted') this.#use(known);
		else this.locked = known;
	}

	#use(known: Known) {
		this.open = known;
		this.locked = undefined;
		this.#settle();
	}

	async unlock() {
		const known = this.locked;
		if (!known) return;
		if ((await known.handle.requestPermission(access)) === 'granted') this.#use(known);
	}

	// Reloading leaves nothing of the previous workspace behind.
	async choose(save: () => Promise<void>) {
		let handle: Folder;
		try {
			const pick = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
			handle = await pick.call(window, { ...access, id: 'typstdocs' });
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') return;
			throw error;
		}
		if ((await handle.requestPermission(access)) !== 'granted')
			throw new Error('Allow TypstDocs to edit the folder, or choose another one.');
		await save();
		const all = await stored('readonly', (store) => store.getAll() as IDBRequest<Known[]>);
		let id: string = crypto.randomUUID();
		for (const known of all) if (await known.handle.isSameEntry(handle)) id = known.id;
		const known: Known = { id, handle };
		await stored('readwrite', (store) => {
			store.put(known, id);
			return store.put(known, 'current');
		});
		location.assign('./');
	}

	async leave(save: () => Promise<void>) {
		await save();
		await stored('readwrite', (store) => store.delete('current'));
		location.assign('./');
	}
}

export const deviceFolder = new DeviceFolder();
