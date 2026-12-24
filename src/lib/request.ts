// True in the version that runs without a server.
export const browserOnly = import.meta.env.VITE_BROWSER_ONLY === 'true';

// Sends a request to the server, or to the worker that replaces it.
export async function request(url: string, init: RequestInit = {}) {
	if (!browserOnly) return fetch(url, init);
	const client = await import('./browser/client.js');
	return client.request(url, init);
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
