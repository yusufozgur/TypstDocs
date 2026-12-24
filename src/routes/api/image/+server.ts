import { openWorkspace } from '#lib/server/workspace.js';
import { extname } from 'node:path';
import type { RequestHandler } from './$types';

const formats = new Map(
	Object.entries({
		'.png': 'png',
		'.jpg': 'jpeg',
		'.jpeg': 'jpeg',
		'.webp': 'webp',
		'.gif': 'gif',
		'.svg': 'svg+xml'
	})
);
export const GET: RequestHandler = async ({ request, url }) => {
	const path = url.searchParams.get('path') ?? '';
	const type = formats.get(extname(path).toLowerCase());
	if (!type) return new Response(null, { status: 415 });
	try {
		const workspace = await openWorkspace();
		const { size, modifiedMs } = await workspace.metadata(path);
		// Redrawing a figure revalidates its images instead of downloading them again.
		const etag = '"' + size + '-' + modifiedMs + '"';
		if (request.headers.get('if-none-match') === etag)
			return new Response(null, { status: 304, headers: { ETag: etag } });
		const bytes = await workspace.read(path);
		return new Response(new Uint8Array(bytes), {
			headers: {
				'Content-Type': 'image/' + type,
				'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
				'X-Content-Type-Options': 'nosniff',
				'Cross-Origin-Resource-Policy': 'same-origin',
				'Cache-Control': 'private, no-cache',
				ETag: etag
			}
		});
	} catch {
		return new Response(null, { status: 404 });
	}
};
