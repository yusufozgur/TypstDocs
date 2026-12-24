import { dirname, extname, join, posix } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { openWorkspace } from './workspace.js';
import type { TypDoc } from '../document/schema.js';

// Chooses a path inside the project for each source. Files keep their path relative to the
// manuscript, and those from parent folders move into the project.
export function projectPaths() {
	const names = new Map<string, string>();
	const taken = new Set<string>();
	return (src: string) => {
		const path = posix.normalize(src);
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

// Copies the images and BibTeX files into the folder and points the document to the copies.
export async function stageAssets(doc: TypDoc, path: string, cwd: string) {
	const workspace = await openWorkspace();
	const place = projectPaths();
	const files = new Map<string, Buffer>();
	async function stage(src: string, bib = false) {
		const ext = extname(src).toLowerCase();
		if (bib ? ext !== '.bib' : !['.jpeg', '.jpg', '.png', '.svg', '.webp', '.gif'].includes(ext))
			throw new Error('Unsupported asset type');
		const name = place(src);
		if (files.has(name)) return name;
		const data = await workspace.read(join(dirname(path), src));
		await mkdir(join(cwd, dirname(name)), { recursive: true });
		await writeFile(join(cwd, name), data);
		files.set(name, data);
		return name;
	}
	for (const block of doc.content.content) {
		if (block.type === 'figure')
			for (const panel of block.attrs.panels) panel.src = await stage(panel.src);
		if (block.type === 'bibliography')
			for (const [i, src] of block.attrs.files.entries())
				block.attrs.files[i] = await stage(src, true);
	}
	return files;
}
