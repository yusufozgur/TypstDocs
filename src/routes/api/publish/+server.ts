import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateDocument } from '#lib/document/schema.js';
import { serializeTypst } from '#lib/typst/serialize.js';
import type { RequestHandler } from './$types';

let running = 0;
export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	const format = url.searchParams.get('format');
	if (format !== 'pdf' && format !== 'html' && format !== 'typ')
		return new Response(null, { status: 400 });
	let source: string;
	try {
		source = serializeTypst(validateDocument(await request.json()));
	} catch {
		return new Response('Invalid manuscript.', { status: 400 });
	}
	const headers = {
		'Cache-Control': 'no-store',
		'Content-Disposition': 'attachment; filename="main.' + format + '"',
		'X-Content-Type-Options': 'nosniff'
	};
	if (format === 'typ') return new Response(source, { headers });
	if (running >= 2) return new Response('Compiler busy. Try again.', { status: 503 });
	running++;
	let cwd: string | undefined;
	try {
		cwd = await mkdtemp(join(tmpdir(), 'typstdocs-build-'));
		await writeFile(join(cwd, 'main.typ'), source);
		const name = 'main.' + format;
		await promisify(execFile)(
			'typst',
			[
				'compile',
				'--root',
				'.',
				...(format === 'html' ? ['--features', 'html'] : []),
				'main.typ',
				name
			],
			{ cwd, timeout: 15000, maxBuffer: 65536, signal: request.signal }
		);
		const bytes = await readFile(join(cwd, name));
		return new Response(new Uint8Array(bytes), {
			headers: {
				...headers,
				'Content-Type': format === 'pdf' ? 'application/pdf' : 'text/html; charset=utf-8'
			}
		});
	} catch {
		return new Response('Typesetting failed. Check the Typst installation and try again.', {
			status: 422
		});
	} finally {
		running--;
		if (cwd) await rm(cwd, { recursive: true, force: true });
	}
};
