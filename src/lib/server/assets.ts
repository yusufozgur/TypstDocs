import { dirname, join, extname } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { openWorkspace } from './workspace.js';
import type { TypDoc } from '../document/schema.js';

export async function stageAssets(doc: TypDoc, path: string, cwd: string) {
	const workspace = await openWorkspace();
	let count = 0;
	async function stage(src: string, bib = false) {
		const ext = extname(src).toLowerCase();
		if (bib ? ext !== '.bib' : !['.jpeg', '.jpg', '.png', '.svg', '.webp', '.gif'].includes(ext))
			throw new Error('Unsupported asset type');
		const name = 'asset-' + count++ + ext;
		await writeFile(join(cwd, name), await workspace.read(join(dirname(path), src)));
		return name;
	}
	for (const block of doc.content.content) {
		if (block.type === 'figure')
			for (const panel of block.attrs.panels) panel.src = await stage(panel.src);
		if (block.type === 'bibliography')
			for (const [i, src] of block.attrs.files.entries())
				block.attrs.files[i] = await stage(src, true);
	}
}
