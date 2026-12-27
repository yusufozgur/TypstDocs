// True in the version that runs without a server.
export const browserOnly = import.meta.env.VITE_BROWSER_ONLY === 'true';

// Sends a request to the server, or to the worker that replaces it.
export async function request(url: string, init: RequestInit = {}) {
	if (!browserOnly) return fetch(url, init);
	const client = await import('./browser/client.js');
	return client.request(url, init);
}

// Reports a refused request. Callers decide by the status, because messages can change.
export class RequestError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
	}
}

// The status of a request whose editing permission expired or went to another editor.
export const leaseExpired = 423;

export async function requestJson<T>(
	url: string,
	fields: Record<string, unknown>,
	fallback: string,
	init: RequestInit = {}
) {
	const response = await request(url, {
		...init,
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(fields)
	});
	if (!response.ok) throw new RequestError((await response.text()) || fallback, response.status);
	return (await response.json()) as T;
}

// Shows an image of the workspace.
export function showImage(path: string) {
	return (image: HTMLImageElement) => {
		const url = '/api/image?path=' + encodeURIComponent(path);
		if (!browserOnly) {
			image.src = url;
			return;
		}
		let source = '';
		let removed = false;
		void request(url).then(async (response) => {
			const blob = await response.blob();
			if (removed) return;
			// An empty image reports an error, as a missing file does.
			source = URL.createObjectURL(blob);
			image.src = source;
		});
		return () => {
			removed = true;
			URL.revokeObjectURL(source);
		};
	};
}
