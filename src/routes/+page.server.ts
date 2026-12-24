import { basename } from 'node:path';

export function load() {
	const root = process.env.TYPSTDOCS_WORKSPACE ?? process.cwd();
	return { workspace: basename(root) || root, document: process.env.TYPSTDOCS_DOCUMENT || null };
}
