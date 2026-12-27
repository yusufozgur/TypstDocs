import { compileTypst, readAsset } from '#lib/server/typst.js';
import { publish } from '#lib/typst/publish.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	return publish(request, { read: readAsset, compile: compileTypst });
};
