import { deviceFolder } from './folder.svelte.js';
import type { Answer, Message } from './worker.js';

type Pending = { resolve: (response: Response) => void; reject: (reason: Error) => void };

let worker: Worker | undefined;
let last = 0;
const pending = new Map<number, Pending>();

function send(message: Message) {
	if (!worker) {
		worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
		worker.onmessage = ({ data: { id, status, type, body } }: MessageEvent<Answer>) => {
			const headers = { 'Content-Type': type };
			// Some statuses do not allow a body.
			pending.get(id)?.resolve(new Response(body.byteLength ? body : null, { status, headers }));
			pending.delete(id);
		};
		worker.onerror = () => {
			for (const { reject } of pending.values()) reject(new Error('TypstDocs stopped working.'));
			pending.clear();
		};
		worker.postMessage({ typst: new URL('typst/', location.href).href } satisfies Message);
		const { open } = deviceFolder;
		if (open) worker.postMessage({ folder: open.handle, workspace: open.id } satisfies Message);
	}
	worker.postMessage(message);
}

let asked = false;

// Asks the browser not to delete the files when it runs low on space.
function keepFiles() {
	if (asked || deviceFolder.open) return;
	asked = true;
	void navigator.storage?.persist?.();
}

export function request(url: string, { method = 'GET', body, signal }: RequestInit) {
	return new Promise<Response>((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason as Error);
		const id = ++last;
		let sent = false;
		pending.set(id, { resolve, reject });
		signal?.addEventListener('abort', () => {
			if (!pending.delete(id)) return;
			if (sent) send({ id, abort: true });
			reject(signal.reason as Error);
		});
		if (typeof body === 'string' && body.startsWith('{"action":"save"')) keepFiles();
		void deviceFolder.ready.then(() => {
			if (!pending.has(id)) return;
			sent = true;
			send({ id, url, method, body: body as string | Blob | null | undefined });
		});
	});
}
