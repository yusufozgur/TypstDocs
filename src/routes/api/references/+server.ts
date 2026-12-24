import { json } from '@sveltejs/kit';
import { compileTypst, describeFailure } from '#lib/server/typst.js';
import { openWorkspace } from '#lib/server/workspace.js';
import { serializeReferences } from '#lib/typst/serialize.js';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { RequestHandler } from './$types';

async function readBibliographies(path: string, files: string[]) {
	const workspace = await openWorkspace();
	const root = dirname(path);
	return Promise.all(
		files.map((file) =>
			workspace.read(join(root, file)).catch(() => {
				throw new Error('Cannot read ' + file + '.');
			})
		)
	);
}

function citationKeys(sources: Buffer[]) {
	const keys = new Set<string>();
	for (const source of sources) {
		for (const match of source
			.toString('utf8')
			.matchAll(/^\s*@(?!comment\b|string\b|preamble\b)[\w-]+\s*[{(]\s*([^,\s{}]+)\s*,/gim))
			keys.add(match[1]);
	}
	return keys;
}

function onlyBibTeX(files: unknown): files is string[] {
	return (
		Array.isArray(files) &&
		files.every((file) => typeof file === 'string' && file.toLowerCase().endsWith('.bib'))
	);
}

export const GET: RequestHandler = async ({ url }) => {
	const files = url.searchParams.get('bibs')?.split('\n') ?? [];
	if (!onlyBibTeX(files)) return new Response(null, { status: 400 });
	try {
		const sources = await readBibliographies(url.searchParams.get('path') ?? '', files);
		return json([...citationKeys(sources)].sort(), { headers: { 'Cache-Control': 'no-store' } });
	} catch {
		return new Response(null, { status: 404 });
	}
};

// Formats the cited works of each references block, as an HTML page with one section per block.
export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	const { path, blocks, cited } = (await request.json()) as Record<string, unknown>;
	if (
		typeof path !== 'string' ||
		!Array.isArray(blocks) ||
		!blocks.every(onlyBibTeX) ||
		!Array.isArray(cited)
	)
		return new Response(null, { status: 400 });
	const files = [...new Set(blocks.flat())];
	let sources: Buffer[];
	try {
		sources = await readBibliographies(path, files);
	} catch (error) {
		return new Response((error as Error).message, { status: 404 });
	}
	const known = citationKeys(sources);
	const keys = cited.filter((key): key is string => typeof key === 'string' && known.has(key));
	const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
	if (!keys.length) return new Response('', { headers });
	try {
		const page = await compileTypst(
			'html',
			async (folder) => {
				const names = sources.map((_, i) => 'asset-' + i + '.bib');
				await Promise.all(sources.map((source, i) => writeFile(join(folder, names[i]), source)));
				const staged = blocks.map((block) => block.map((file) => names[files.indexOf(file)]));
				return serializeReferences(staged, keys);
			},
			{ signal: request.signal, systemFonts: false }
		);
		return new Response(new Uint8Array(page), {
			headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }
		});
	} catch (error) {
		return new Response(describeFailure(error), { status: 422 });
	}
};
