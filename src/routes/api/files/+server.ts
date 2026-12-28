import { json } from '@sveltejs/kit';
import { openWorkspace } from '#lib/server/workspace.js';
import { workspaceFiles } from '#lib/server/workspace-files.js';
import { refuse } from '#lib/server/refuse.js';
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

export const POST: RequestHandler = async ({ request }) => {
	try {
		const { action, path, name, folder, text, revision, ending } = (await request.json()) as Record<
			string,
			unknown
		>;
		if (typeof path !== 'string') return new Response(null, { status: 400 });
		const workspace = await openWorkspace();
		if (action === 'find' && typeof ending === 'string') return json(await workspace.find(ending));
		const files = workspaceFiles(workspace);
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
		return refuse(error);
	}
};
