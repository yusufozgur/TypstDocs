import type { TypDoc } from '../document/schema.js';
import { imageFile } from '../document/panels.js';
import { beside, extname, normalize, type Bytes } from '../paths.js';

// Reads a file of the workspace.
export type Read = (path: string) => Promise<Bytes>;

export class MissingFile extends Error {
	constructor(path: string) {
		super('Cannot read ' + path + '.');
	}
}

// Chooses a path inside the project for each source. Files keep their path relative to the
// manuscript, and those from parent folders move into the project.
export function projectPaths() {
	const names = new Map<string, string>();
	const taken = new Set<string>();
	return (src: string) => {
		const path = normalize(src);
		const known = names.get(path);
		if (known) return known;
		const inside = path.replace(/^(?:\.\.\/)+/u, '');
		const ext = extname(inside);
		let name = inside;
		// Some systems ignore case in file names.
		for (let i = 2; taken.has(name.toLowerCase()); i++)
			name = inside.slice(0, inside.length - ext.length) + '-' + i + ext;
		taken.add(name.toLowerCase());
		names.set(path, name);
		return name;
	};
}

// Reads the images and BibTeX files of a document, and points the document to their paths in
// the project.
export async function stageAssets(doc: TypDoc, path: string, read: Read) {
	const place = projectPaths();
	const files = new Map<string, Bytes>();
	async function stage(src: string, allowed: RegExp) {
		if (!allowed.test(src)) throw new Error('Unsupported asset type');
		const name = place(src);
		if (!files.has(name))
			files.set(
				name,
				await read(beside(path, src)).catch(() => {
					throw new MissingFile(src);
				})
			);
		return name;
	}
	for (const block of doc.content.content) {
		if (block.type === 'figure')
			for (const panel of block.attrs.panels) panel.src = await stage(panel.src, imageFile);
		if (block.type === 'bibliography')
			for (const [i, src] of block.attrs.files.entries())
				block.attrs.files[i] = await stage(src, /\.bib$/i);
	}
	return files;
}
