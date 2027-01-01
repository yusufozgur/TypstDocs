import type { TypDoc } from '#lib/document/schema.js';
export type Draft = { id: string; file: string; document: TypDoc; revision: string; time: number };
let connection: Promise<IDBDatabase> | undefined;
function database() {
	return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('typstdocs', 1);
		request.onupgradeneeded = () =>
			request.result.createObjectStore('drafts', { keyPath: 'id' }).createIndex('file', 'file');
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Storage failed'));
	}));
}
export async function drafts(file: string): Promise<Draft[]> {
	const db = await database();
	return new Promise<Draft[]>((resolve, reject) => {
		const request = db.transaction('drafts').objectStore('drafts').index('file').getAll(file);
		request.onsuccess = () => resolve(request.result as Draft[]);
		request.onerror = () => reject(request.error ?? new Error('Read failed'));
	});
}
// Gives drafts the new paths of files that move.
export async function moveDrafts(workspace: string, moved: (path: string) => string) {
	const db = await database();
	return new Promise<void>((resolve, reject) => {
		const tx = db.transaction('drafts', 'readwrite');
		const request = tx.objectStore('drafts').openCursor();
		request.onsuccess = () => {
			const cursor = request.result;
			if (!cursor) return;
			const draft = cursor.value as Draft;
			const path = draft.file.slice(workspace.length + 1);
			if (draft.file === workspace + '/' + path && moved(path) !== path)
				cursor.update({ ...draft, file: workspace + '/' + moved(path) });
			cursor.continue();
		};
		tx.oncomplete = () => resolve();
		tx.onabort = () => reject(tx.error ?? new Error('Draft write failed'));
	});
}
export async function changeDraft(id: string, draft?: Draft) {
	const db = await database();
	return new Promise<void>((resolve, reject) => {
		const tx = db.transaction('drafts', 'readwrite');
		const store = tx.objectStore('drafts');
		if (draft) store.put(draft);
		else store.delete(id);
		tx.oncomplete = () => resolve();
		tx.onabort = () => reject(tx.error ?? new Error('Draft write failed'));
	});
}
