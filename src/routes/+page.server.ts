import { createHash } from 'node:crypto';
import { basename } from 'node:path';

export function load() {
	const root = process.env.TYPSTDOCS_WORKSPACE ?? process.cwd();
	return {
		workspaceId: createHash('sha256').update(root).digest('hex'),
		workspace: basename(root) || root,
		document: process.env.TYPSTDOCS_DOCUMENT || null
	};
}
