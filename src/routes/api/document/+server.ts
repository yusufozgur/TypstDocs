import { json } from '@sveltejs/kit';
import { documents } from '#lib/server/documents.js';
import { RevisionConflict } from '#lib/server/file-revisions.js';
import { DocumentBusy, LeaseExpired } from '#lib/server/locks.js';
import { openWorkspace } from '#lib/server/workspace.js';
import { leaseExpired } from '#lib/request.js';
import type { TypDoc } from '#lib/document/schema.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	try {
		const { action, path, token, revision, document, keepOther } = (await request.json()) as {
			action: string;
			path: string;
			token: string;
			revision: string;
			document: TypDoc;
			keepOther?: boolean;
		};
		if (typeof path !== 'string') return new Response(null, { status: 400 });
		const store = documents(await openWorkspace());
		switch (action) {
			case 'create':
				return json(await store.create(path));
			case 'load':
				return json(await store.load(path));
			case 'edit':
			case 'takeover':
				try {
					return json(await store.edit(path, { takeover: action === 'takeover' }));
				} catch (error) {
					if (error instanceof DocumentBusy) return json(await store.load(path));
					throw error;
				}
			case 'renew':
				await store.renew(token);
				return json({});
			case 'close':
				await store.close(token);
				return json({});
			case 'save':
				return json({
					revision: await store.save(path, document, revision, token, keepOther === true)
				});
			default:
				return new Response(null, { status: 400 });
		}
	} catch (error) {
		if (error instanceof RevisionConflict)
			return new Response('File changed on disk. Your edits are still here.', { status: 409 });
		if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
			return new Response('That file already exists.', { status: 409 });
		if (error instanceof LeaseExpired) return new Response(error.message, { status: leaseExpired });
		return new Response('Cannot access this manuscript. Check its format and permissions.', {
			status: 400
		});
	}
};
