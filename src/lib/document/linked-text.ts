import type { LinkedText } from './typdoc.generated.js';

// The text of captions, footnotes and author names, which can contain links.
export function plainText(text: LinkedText) {
	return text.map((part) => part.text).join('');
}

export function textOf(text: string): LinkedText {
	return text ? [{ type: 'text', text }] : [];
}

export function isAddress(href: unknown) {
	return typeof href === 'string' && /^(?:https?:\/\/|mailto:)\S+$/u.test(href);
}

// Reads the text from the HTML of copied content, which another page may have written.
export function parseText(json = ''): LinkedText {
	try {
		const parts: unknown = JSON.parse(json);
		if (!Array.isArray(parts)) return [];
		return parts.flatMap((part: Partial<LinkedText[number]> | null): LinkedText => {
			if (typeof part?.text !== 'string' || !part.text) return [];
			const href = part.marks?.[0]?.attrs?.href;
			const text = { type: 'text' as const, text: part.text };
			return [
				href && isAddress(href) ? { ...text, marks: [{ type: 'link', attrs: { href } }] } : text
			];
		});
	} catch {
		return [];
	}
}
