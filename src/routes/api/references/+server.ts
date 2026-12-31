import { compileTypst, readAsset } from '#lib/server/typst.js';
import { formatReferences, listWorks } from '#lib/typst/publish.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ request }) => listWorks(request, { read: readAsset });

export const POST: RequestHandler = async ({ request }) => {
	return formatReferences(request, { read: readAsset, compile: compileTypst });
};
