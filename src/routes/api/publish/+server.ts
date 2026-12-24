import { compileTypst, readAsset } from '#lib/server/typst.js';
import { publish } from '#lib/typst/publish.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	return publish(request, { read: readAsset, compile: compileTypst });
};
