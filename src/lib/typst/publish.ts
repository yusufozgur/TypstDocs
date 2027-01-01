import { validateDocument } from '../document/schema.js';
import { beside, type Bytes } from '../paths.js';
import { listEntries, type Entry } from './bibtex.js';
import { explainMath } from './diagnostics.js';
import { MissingFile, stageAssets, type Read } from './project.js';
import { math, serializeReferences, serializeTypst } from './serialize.js';
import { findTemplate } from './templates/index.js';
import { zip } from './zip.js';

// Compiles main.typ, which can use the given files. Rejects with Typst's report as `stderr`.
export type Compile = (
	format: 'pdf' | 'html' | 'svg',
	source: string,
	files: Map<string, Bytes>,
	options: { signal: AbortSignal; systemFonts?: boolean }
) => Promise<Bytes>;

type Services = { read: Read; compile: Compile };

const noStore = { 'Cache-Control': 'no-store' };
const types = {
	pdf: 'application/pdf',
	html: 'text/html; charset=utf-8',
	svg: 'image/svg+xml'
};

function describeFailure(error: unknown) {
	if (error instanceof MissingFile) return error.message;
	const { code, killed, stderr } = error as { code?: unknown; killed?: boolean; stderr?: string };
	if (code === 'ENOENT') return 'Typst is not installed.';
	if (killed) return 'Typesetting took too long.';
	const reasons = stderr?.match(/^error: .*/gmu);
	if (!reasons) return 'Typesetting failed.';
	const broken = reasons.some((reason) =>
		/citation key .* is not present|label .* does not exist|does not contain a bibliography/u.test(
			reason
		)
	);
	return (
		(broken
			? 'Some references are broken. The editor highlights them in red. '
			: 'Typesetting failed. ') + reasons.join('\n')
	);
}

async function renderEquation(request: Request, compile: Compile) {
	const { source, block = true } = (await request.json()) as { source: string; block?: boolean };
	// Subscripts extend below the measured height of inline math.
	const margin = block ? '5pt' : '(x: 1pt, y: 5pt)';
	let page: string;
	try {
		page = '#set page(width: auto, height: auto, margin: ' + margin + ')\n' + math(source, block);
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Invalid equation.';
		return new Response(message, { status: 400 });
	}
	try {
		// Typst embeds its math font. Scanning system fonts takes most of the compile time.
		const systemFonts = /\P{ASCII}/u.test(source);
		const svg = await compile('svg', page, new Map(), { signal: request.signal, systemFonts });
		return new Response(svg, { headers: { ...noStore, 'Content-Type': types.svg } });
	} catch (error) {
		const report = (error as { stderr?: string }).stderr ?? '';
		return new Response(explainMath(report, source, block) ?? describeFailure(error), {
			status: 422
		});
	}
}

function addStyleSheet(page: Bytes, sheet: string) {
	const text = new TextDecoder().decode(page);
	return new TextEncoder().encode(
		text.replace('</head>', () => '<style>' + sheet + '</style></head>')
	);
}

// Answers a request to export a manuscript, or to render an equation as SVG.
export async function publish(request: Request, { read, compile }: Services) {
	const query = new URL(request.url).searchParams;
	const format = query.get('format') ?? '';
	if (format === 'svg') return renderEquation(request, compile);
	if (!['pdf', 'html', 'typ', 'zip'].includes(format)) return new Response(null, { status: 400 });
	const html = format === 'html';
	let doc;
	let source: string;
	try {
		doc = validateDocument(await request.json());
	} catch {
		return new Response('Invalid manuscript.', { status: 400 });
	}
	try {
		source = serializeTypst(doc, html);
	} catch (error) {
		// A valid manuscript can still be unfinished, such as a figure without an image.
		return new Response((error as Error).message, { status: 422 });
	}
	const headers = {
		...noStore,
		'Content-Disposition': 'attachment; filename="main.' + format + '"',
		'X-Content-Type-Options': 'nosniff'
	};
	if (format === 'typ') return new Response(source, { headers });
	try {
		const files = await stageAssets(doc, query.get('path') ?? '', read);
		source = serializeTypst(doc, html);
		// Compiling a project proves that the archive holds everything it needs.
		const target = html ? 'html' : 'pdf';
		const bytes = await compile(target, source, files, { signal: request.signal });
		if (format === 'zip') {
			const parts = new FormData();
			const main = new TextEncoder().encode(source);
			parts.set('project', await zip(new Map([['main.typ', main], ...files])));
			parts.set('source', new Blob([source], { type: 'text/plain' }));
			return new Response(parts, { headers: noStore });
		}
		const output = html
			? addStyleSheet(bytes, findTemplate(doc.publication.template).html.sheet)
			: bytes;
		return new Response(output, { headers: { ...headers, 'Content-Type': types[target] } });
	} catch (error) {
		return new Response(describeFailure(error), { status: 422 });
	}
}

function readBibliographies(read: Read, path: string, files: string[]) {
	return Promise.all(
		files.map((file) =>
			read(beside(path, file)).catch(() => {
				throw new MissingFile(file);
			})
		)
	);
}

function citationKeys(sources: Bytes[]) {
	const keys = new Set<string>();
	for (const source of sources) {
		for (const { key } of listEntries(new TextDecoder().decode(source))) keys.add(key);
	}
	return keys;
}

function onlyBibTeX(files: unknown): files is string[] {
	return (
		Array.isArray(files) &&
		files.every((file) => typeof file === 'string' && file.toLowerCase().endsWith('.bib'))
	);
}

// Lists the works in BibTeX files, sorted by citation key.
export async function listWorks(request: Request, { read }: Pick<Services, 'read'>) {
	const query = new URL(request.url).searchParams;
	const files = query.get('bibs')?.split('\n') ?? [];
	if (!onlyBibTeX(files)) return new Response(null, { status: 400 });
	try {
		const sources = await readBibliographies(read, query.get('path') ?? '', files);
		const works = new Map<string, Entry>();
		for (const source of sources)
			for (const entry of listEntries(new TextDecoder().decode(source)))
				if (!works.has(entry.key)) works.set(entry.key, entry);
		const sorted = [...works.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
		return Response.json(sorted, { headers: noStore });
	} catch {
		return new Response(null, { status: 404 });
	}
}

// Formats the cited works of each references block, as an HTML page with one section per block.
export async function formatReferences(request: Request, { read, compile }: Services) {
	const { path, blocks, cited } = (await request.json()) as Record<string, unknown>;
	if (
		typeof path !== 'string' ||
		!Array.isArray(blocks) ||
		!blocks.every(onlyBibTeX) ||
		!Array.isArray(cited) ||
		cited.length !== blocks.length + 1 ||
		!cited.every(Array.isArray)
	)
		return new Response(null, { status: 400 });
	const files = [...new Set(blocks.flat())];
	const headers = { ...noStore, 'X-Content-Type-Options': 'nosniff' };
	try {
		const sources = await readBibliographies(read, path, files);
		const known = citationKeys(sources);
		const keys = cited.map((group: unknown[]) =>
			group.filter((key): key is string => typeof key === 'string' && known.has(key))
		);
		if (!keys.flat().length) return new Response('', { headers });
		const names = sources.map((_, i) => 'asset-' + i + '.bib');
		const staged = blocks.map((block) => block.map((file) => names[files.indexOf(file)]));
		const page = await compile(
			'html',
			serializeReferences(staged, keys),
			new Map(sources.map((source, i) => [names[i], source])),
			{ signal: request.signal, systemFonts: false }
		);
		return new Response(page, {
			headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }
		});
	} catch (error) {
		return new Response(describeFailure(error), {
			status: error instanceof MissingFile ? 404 : 422
		});
	}
}
