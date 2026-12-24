import { stageAssets } from '#lib/server/assets.js';
import { explainMath } from '#lib/typst/diagnostics.js';
import { math } from '#lib/typst/serialize.js';
import type { TypDoc } from '#lib/document/schema.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateDocument } from '#lib/document/schema.js';
import { serializeTypst } from '#lib/typst/serialize.js';
import type { RequestHandler } from './$types';

let running = 0;
const waiting: (() => void)[] = [];

async function acquireCompiler() {
	if (running < 2) running++;
	else await new Promise<void>((resolve) => waiting.push(resolve));
}

function releaseCompiler() {
	const next = waiting.shift();
	if (next) next();
	else running--;
}

function describeFailure(error: unknown) {
	const { code, killed, stderr } = error as { code?: unknown; killed?: boolean; stderr?: string };
	if (code === 'ENOENT') return 'Typst is not installed or a file is missing.';
	if (killed) return 'Typesetting took too long.';
	const reasons = stderr?.match(/^error: .*/gmu);
	return reasons ? 'Typesetting failed. ' + reasons.join('\n') : 'Typesetting failed.';
}

export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	const format = url.searchParams.get('format');
	if (format !== 'pdf' && format !== 'html' && format !== 'typ' && format !== 'svg')
		return new Response(null, { status: 400 });
	let source: string;
	let doc: TypDoc | undefined;
	let systemFonts = true;
	let explain: (report: string) => string | undefined = () => undefined;
	try {
		if (format === 'svg') {
			const body = (await request.json()) as { source: string; block?: boolean };
			const block = body.block !== false;
			// Subscripts extend below the measured height of inline math.
			const margin = block ? '5pt' : '(x: 1pt, y: 5pt)';
			source =
				'#set page(width: auto, height: auto, margin: ' + margin + ')\n' + math(body.source, block);
			// Typst embeds its math font. Scanning system fonts takes most of the compile time.
			explain = (report) => explainMath(report, body.source, block);
			systemFonts = /\P{ASCII}/u.test(body.source);
		} else {
			doc = validateDocument(await request.json());
			source = serializeTypst(doc, format === 'html');
		}
	} catch (error) {
		const message = format === 'svg' && error instanceof Error ? error.message : '';
		return new Response(message || 'Invalid manuscript.', { status: 400 });
	}
	const headers = {
		'Cache-Control': 'no-store',
		'Content-Disposition': 'attachment; filename="main.' + format + '"',
		'X-Content-Type-Options': 'nosniff'
	};
	if (format === 'typ') return new Response(source, { headers });
	await acquireCompiler();
	let cwd: string | undefined;
	try {
		request.signal.throwIfAborted();
		cwd = await mkdtemp(join(tmpdir(), 'typstdocs-build-'));
		if (doc) {
			await stageAssets(doc, url.searchParams.get('path') ?? '', cwd);
			source = serializeTypst(doc, format === 'html');
		}
		await writeFile(join(cwd, 'main.typ'), source);
		const name = 'main.' + format;
		await promisify(execFile)(
			'typst',
			[
				'compile',
				'--root',
				'.',
				...(systemFonts ? [] : ['--ignore-system-fonts']),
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
				'Content-Type':
					format === 'svg'
						? 'image/svg+xml'
						: format === 'pdf'
							? 'application/pdf'
							: 'text/html; charset=utf-8'
			}
		});
	} catch (error) {
		const report = (error as { stderr?: string }).stderr ?? '';
		return new Response(explain(report) ?? describeFailure(error), { status: 422 });
	} finally {
		releaseCompiler();
		if (cwd) await rm(cwd, { recursive: true, force: true });
	}
};
