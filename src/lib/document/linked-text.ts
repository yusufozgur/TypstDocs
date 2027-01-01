import type { CaptionText, LinkedText } from './typdoc.generated.js';

export type Citation = { key: string; form: 'parenthetical' | 'prose'; supplement: string };

// How the editor shows a citation: [@key, p. 12], or @key [p. 12] in prose, as in Typst.
export function citationText({ key, form, supplement }: Citation) {
	const place = supplement.trim();
	if (form === 'prose') return '@' + key + (place && ' [' + place + ']');
	return '[@' + key + (place && ', ' + place) + ']';
}

// The text of captions, footnotes and author names, which can contain links. Captions can also
// contain citations and cross-references. The function names the target of a cross-reference.
export function plainText(text: CaptionText, nameOf: (id: string) => string = () => '…') {
	return text
		.map((part) => {
			if (part.type === 'text') return part.text;
			if (part.type === 'citation') return citationText(part.attrs);
			return '[' + nameOf(part.attrs.target) + ']';
		})
		.join('');
}

export function textOf(text: string): LinkedText {
	return text ? [{ type: 'text', text }] : [];
}

// Leaves out control characters, which are invisible and come with text copied from some programs.
export function withoutControls(text: string) {
	return text.replace(/(?![\t\n\r])\p{Cc}/gu, '');
}

export function isAddress(href: unknown) {
	return typeof href === 'string' && /^(?:https?:\/\/|mailto:)\S+$/u.test(href);
}

// Reads parts from the HTML of copied content, which another page may have written.
type CopiedPart = {
	type?: unknown;
	text?: unknown;
	attrs?: Record<string, unknown>;
	marks?: { attrs?: { href?: unknown } }[];
};

function readParts<Part>(json: string, read: (part: CopiedPart) => Part[]) {
	try {
		const parts: unknown = JSON.parse(json);
		if (!Array.isArray(parts)) return [];
		return parts.flatMap((part: CopiedPart | null) => {
			if (!part) return [];
			const href = part.marks?.[0]?.attrs?.href;
			const marks = isAddress(href) && [{ type: 'link' as const, attrs: { href: String(href) } }];
			return read(part).map((item) => (marks ? { ...item, marks } : item));
		});
	} catch {
		return [];
	}
}

function readText({ text }: CopiedPart): LinkedText {
	return typeof text === 'string' && text ? [{ type: 'text', text }] : [];
}

export function parseText(json = ''): LinkedText {
	return readParts(json, readText);
}

export function parseCaption(json = ''): CaptionText {
	return readParts(json, (part): CaptionText => {
		const { key, form, supplement, target } = part.attrs ?? {};
		const names = (value: unknown): value is string =>
			typeof value === 'string' && /\S/u.test(value);
		if (part.type === 'citation' && names(key))
			return [
				{
					type: 'citation',
					attrs: {
						key,
						form: form === 'prose' ? 'prose' : 'parenthetical',
						supplement: typeof supplement === 'string' ? supplement : ''
					}
				}
			];
		if (part.type === 'crossReference' && names(target))
			return [{ type: 'crossReference', attrs: { target } }];
		return readText(part);
	});
}
