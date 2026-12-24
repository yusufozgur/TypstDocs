import { json } from '@sveltejs/kit';
import { openWorkspace } from '#lib/server/workspace.js';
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
