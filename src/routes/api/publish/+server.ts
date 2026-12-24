import { stageAssets } from '#lib/server/assets.js';
import { explainMath } from '#lib/typst/diagnostics.js';
import { math } from '#lib/typst/serialize.js';
import type { TypDoc } from '#lib/document/schema.js';
import { zip } from '#lib/server/zip.js';
import { compileTypst, describeFailure } from '#lib/server/typst.js';
import { validateDocument } from '#lib/document/schema.js';
import { serializeTypst } from '#lib/typst/serialize.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	const format = url.searchParams.get('format');
	if (!format || !['pdf', 'html', 'typ', 'svg', 'zip'].includes(format))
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
	try {
		let files = new Map<string, Buffer>();
		const bytes = await compileTypst(
			// Compiling a project proves that the archive holds everything it needs.
			format === 'html' || format === 'svg' ? format : 'pdf',
			async (folder) => {
				if (!doc) return source;
				files = await stageAssets(doc, url.searchParams.get('path') ?? '', folder);
				return (source = serializeTypst(doc, format === 'html'));
			},
			{ signal: request.signal, systemFonts }
		);
		if (format === 'zip') {
			const parts = new FormData();
			const project = zip(new Map([['main.typ', Buffer.from(source)], ...files]));
			parts.set('project', new Blob([new Uint8Array(project)], { type: 'application/zip' }));
			parts.set('source', new Blob([source], { type: 'text/plain' }));
			return new Response(parts, { headers: { 'Cache-Control': 'no-store' } });
		}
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
	}
};
