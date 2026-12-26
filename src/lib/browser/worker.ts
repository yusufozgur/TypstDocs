import { handle, useFolder } from './handler.js';
import { loadTypst } from './typst.js';

export type Message =
	| { typst: string }
	| { folder: FileSystemDirectoryHandle; workspace: string }
	| { id: number; abort: true }
	| { id: number; url: string; method: string; body?: string | Blob | null };
export type Answer = { id: number; status: number; type: string; body: ArrayBuffer };

const active = new Map<number, AbortController>();

self.onmessage = async ({ data }: MessageEvent<Message>) => {
	if ('typst' in data) return loadTypst(data.typst);
	if ('folder' in data) return useFolder(data.folder, data.workspace);
	if ('abort' in data) return active.get(data.id)?.abort();
	const { id, url, method, body } = data;
	const abort = new AbortController();
	active.set(id, abort);
	let response: Response;
	try {
		const request = new Request(new URL(url, location.origin), {
			method,
			body: body ?? undefined,
			signal: abort.signal
		});
		response = await handle(request);
	} catch {
		response = new Response('TypstDocs could not do this.', { status: 500 });
	}
	active.delete(id);
	const bytes = await response.arrayBuffer();
	const type = response.headers.get('Content-Type') ?? '';
	const answer: Answer = { id, status: response.status, type, body: bytes };
	self.postMessage(answer, { transfer: [bytes] });
};
