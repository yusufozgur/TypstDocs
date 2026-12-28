import { json } from '@sveltejs/kit';
import { refuse } from '#lib/server/refuse.js';
import { openWorkspace } from '#lib/server/workspace.js';
import { workspaceFiles } from '#lib/server/workspace-files.js';
import type { RequestHandler } from './$types';

// Adds an image under a name that is still free.
export const POST: RequestHandler = async ({ request, url }) => {
	let bytes: ArrayBuffer;
	try {
		bytes = await request.arrayBuffer();
	} catch {
		return new Response('This image is too large.', { status: 413 });
	}
	try {
		const files = workspaceFiles(await openWorkspace());
		await files.addImage(url.searchParams.get('path') ?? '', bytes);
		return json({});
	} catch (error) {
		return refuse(error);
	}
};
