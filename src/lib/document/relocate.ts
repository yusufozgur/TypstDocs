import { beside, relativeTo } from '../paths.js';
import type { TypDoc } from './schema.js';

// Points a manuscript at the same images and BibTeX files as before, after it or they moved. The
// callback returns the new path of a file. Returns whether any path changed.
export function relocate(
	document: TypDoc,
	from: string,
	to: string,
	moved = (path: string) => path
) {
	let changed = false;
	const update = (src: string) => {
		const file = beside(from, src);
		const path = relativeTo(to, moved(file));
		if (path === relativeTo(from, file)) return src;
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
