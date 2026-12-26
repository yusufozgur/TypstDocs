import { json } from '@sveltejs/kit';
import { openWorkspace } from '#lib/server/workspace.js';
import { FileOperationError, workspaceFiles } from '#lib/server/workspace-files.js';
import { RevisionConflict } from '#lib/server/file-revisions.js';
import { DocumentBusy } from '#lib/server/locks.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const headers = { 'cache-control': 'no-store' };
	try {
		const workspace = await openWorkspace();
		return json(await workspace.list(url.searchParams.get('path') ?? '.'), { headers });
	} catch (error) {
		const code = error instanceof Error && 'code' in error ? error.code : null;
		const status =
			code === 'ENOENT' || code === 'ENOTDIR'
				? 404
				: code === 'EACCES' || code === 'EPERM'
					? 403
					: code
						? 500
						: 400;
		return json({ message: 'Cannot list folder.' }, { status, headers });
	}
};

export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	try {
		const { action, path, name, folder, text, revision } = (await request.json()) as Record<
			string,
			unknown
		>;
		if (typeof path !== 'string') return new Response(null, { status: 400 });
		const files = workspaceFiles(await openWorkspace());
		if (action === 'read')
			return json(await files.read(path), { headers: { 'Cache-Control': 'no-store' } });
		if (action === 'save' && typeof text === 'string' && typeof revision === 'string')
			return json(await files.save(path, text, revision));
		if (action === 'create') await files.create(path);
		else if (
			action === 'rename' &&
			typeof name === 'string' &&
			(folder === undefined || typeof folder === 'string')
		)
			await files.mutate(path, name, folder);
		else if (action === 'delete') await files.mutate(path);
		else return new Response(null, { status: 400 });
		return json({});
	} catch (error) {
		if (error instanceof FileOperationError)
			return new Response(error.message, { status: error.status });
		if (error instanceof RevisionConflict)
			return new Response('File changed on disk. Your edits are still here.', { status: 409 });
		if (error instanceof DocumentBusy)
			return new Response('An editor is using this file or folder. Close it and try again.', {
				status: 409
			});
		if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
			return new Response('That name already exists.', { status: 409 });
		return new Response('Cannot access this workspace entry. Check its path and permissions.', {
			status: 400
		});
	}
};
