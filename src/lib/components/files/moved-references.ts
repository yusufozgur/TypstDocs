import { requestDocument, type Snapshot } from '#lib/components/editor/api.js';
import { relocate } from '#lib/document/relocate.js';
import { requestFile } from './api.js';

type Held = Snapshot & { from: string; path: string };

// Prepares the manuscripts that use an entry, or lie inside it, for its move. The first callback
// returns the new path of a file. Fails if one of them is being edited elsewhere, so that a move
// never breaks a figure. The second callback names the manuscripts that this page updates itself.
export async function holdManuscripts(
	moved: (path: string) => string,
	skip: (path: string) => boolean
) {
	const held: Held[] = [];
	const inside: string[] = [];

	async function release() {
		for (const { path, token } of held.splice(0))
			await requestDocument('close', path, { token }).catch(() => {});
	}

	async function hold(from: string, path: string) {
		const snapshot = await requestDocument('edit', path);
		if (!snapshot.token)
			throw new Error('Close ' + path + ' in the other window first, because it uses this entry.');
		held.push({ ...snapshot, from, path });
	}

	// Call this after the move.
	async function update() {
		const failed: string[] = [];
		// Editing permission for these would have prevented the move.
		for (const path of inside) await hold(path, moved(path)).catch(() => failed.push(moved(path)));
		for (const { from, path, document, revision, token } of held) {
			relocate(document, from, path, moved);
			await requestDocument('save', path, { document, revision, token }).catch(() =>
				failed.push(path)
			);
		}
		if (failed.length)
			throw new Error(
				'The entry moved, but choose the images and BibTeX files again in ' +
					failed.join(', ') +
					'.'
			);
	}

	try {
		for (const path of await requestFile<string[]>('find', '.', { ending: '.typdoc' })) {
			if (skip(path)) continue;
			// A manuscript that cannot be opened cannot be updated either.
			const snapshot = await requestDocument('load', path).catch(() => undefined);
			if (!snapshot || !relocate(snapshot.document, path, moved(path), moved)) continue;
			if (moved(path) === path) await hold(path, path);
			else inside.push(path);
		}
	} catch (error) {
		await release();
		throw error;
	}
	return { update, release };
}
