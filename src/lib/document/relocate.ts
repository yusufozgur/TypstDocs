import { beside, relativeTo } from '../paths.js';
import type { TypDoc } from './schema.js';

// Points a manuscript that moved to another folder at the same images and BibTeX files as before.
// Returns whether any path changed.
export function relocate(document: TypDoc, from: string, to: string) {
	let changed = false;
	const update = (src: string) => {
		const path = relativeTo(to, beside(from, src));
		if (path === relativeTo(from, beside(from, src))) return src;
		changed = true;
		return path;
	};
	for (const block of document.content.content) {
		if (block.type === 'figure')
			for (const panel of block.attrs.panels) panel.src = update(panel.src);
		if (block.type === 'bibliography') block.attrs.files = block.attrs.files.map(update);
	}
	return changed;
}
