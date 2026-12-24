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
export function download(name: string, data: Blob) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(data);
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
