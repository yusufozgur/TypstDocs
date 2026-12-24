import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { browserOnly } from '#lib/request.js';

// The version without a server is a single page that is built once.
export const prerender = browserOnly;

export function load() {
	if (browserOnly)
		return { workspaceId: 'browser', workspace: 'My papers', document: 'example.typdoc' };
	const root = process.env.TYPSTDOCS_WORKSPACE ?? process.cwd();
	return {
		workspaceId: createHash('sha256').update(root).digest('hex'),
		workspace: basename(root) || root,
		document: process.env.TYPSTDOCS_DOCUMENT || null
	};
}
