import { json } from '@sveltejs/kit';
import { openWorkspace } from '#lib/server/workspace.js';
import { dirname, join } from 'node:path';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const files = url.searchParams.get('bibs')?.split('\n') ?? [];
	const root = dirname(url.searchParams.get('path') ?? '');
	const workspace = await openWorkspace();
	const keys = new Set<string>();
	try {
		for (const file of files) {
			if (!file.toLowerCase().endsWith('.bib')) return new Response(null, { status: 400 });
			const text = (await workspace.read(join(root, file))).toString('utf8');
			for (const match of text.matchAll(
				/^\s*@(?!comment\b|string\b|preamble\b)[\w-]+\s*[{(]\s*([^,\s{}]+)\s*,/gim
			))
				keys.add(match[1]);
		}
		return json([...keys].sort(), { headers: { 'Cache-Control': 'no-store' } });
	} catch {
		return new Response(null, { status: 404 });
	}
};
