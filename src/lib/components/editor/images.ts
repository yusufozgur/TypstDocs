import { imageFile } from '#lib/document/panels.js';
import type { WorkspaceEntry } from '#lib/files.js';
import { beside, dirname } from '#lib/paths.js';
import { request } from '#lib/request.js';

const extensions: Record<string, string> = {
	'image/png': '.png',
	'image/jpeg': '.jpg',
	'image/webp': '.webp',
	'image/gif': '.gif',
	'image/svg+xml': '.svg'
};

// The images that a paste or a drop from another program carries. Word processors and
// spreadsheets add a picture of the text they copy, which stays text here.
export function carriedImages(data: DataTransfer | null) {
	const images = [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'));
	const html = images.length ? data!.getData('text/html') : '';
	const text = html && new DOMParser().parseFromString(html, 'text/html').body.textContent;
	return text.trim() ? [] : images;
}

async function holds(path: string, file: File) {
	const response = await request('/api/image?path=' + encodeURIComponent(path));
	if (!response.ok) return false;
	const [stored, given] = await Promise.all([response.arrayBuffer(), file.arrayBuffer()]);
	const bytes = new Uint8Array(given);
	return (
		stored.byteLength === bytes.length &&
		new Uint8Array(stored).every((byte, i) => byte === bytes[i])
	);
}

// Stores an image beside the manuscript under a free name, and returns its path. An image that is
// already there under its own name is used as it is.
export async function storeImage(file: File, manuscript: string, pasted: boolean) {
	const extension = imageFile.exec(file.name)?.[0] ?? extensions[file.type];
	if (!extension) throw new Error('Use a PNG, JPEG, WebP, GIF or SVG image.');
	// Browsers call every copied picture "image".
	const unnamed = pasted && /^image\.\w+$/.test(file.name);
	const now = new Date();
	const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
		.map((part) => String(part).padStart(2, '0'))
		.join('-');
	const name = unnamed ? 'pasted-' + today : file.name.replace(imageFile, '') || 'image';

	const folder = await request('/api/files?path=' + encodeURIComponent(dirname(manuscript)));
	const entries = folder.ok ? ((await folder.json()) as WorkspaceEntry[]) : [];
	// Some systems do not distinguish upper and lower case.
	const taken = new Set(entries.map((entry) => entry.name.toLowerCase()));
	for (let number = 1; ; number++) {
		const candidate = name + (number > 1 || unnamed ? '-' + number : '') + extension;
		const path = beside(manuscript, candidate);
		if (taken.has(candidate.toLowerCase())) {
			if (!unnamed && (await holds(path, file))) return path;
			continue;
		}
		const response = await request('/api/upload?path=' + encodeURIComponent(path), {
			method: 'POST',
			headers: { 'Content-Type': 'application/octet-stream' },
			body: file
		});
		if (response.ok) return path;
		// Another program took the name in the meantime.
		if (response.status !== 409) throw new Error(await response.text());
	}
}
