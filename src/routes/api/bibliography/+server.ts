import { json } from '@sveltejs/kit';
import { dirname, join } from 'node:path';
import { FileError, isBibPath } from '#lib/files.js';
import { RevisionConflict } from '#lib/server/file-revisions.js';
import { DocumentBusy } from '#lib/server/locks.js';
import { openWorkspace } from '#lib/server/workspace.js';
import { workspaceFiles } from '#lib/server/workspace-files.js';
import type { RequestHandler } from './$types';

const headers = { 'Cache-Control': 'no-store' };

function hasCode(error: unknown, code: string) {
	return error instanceof Error && 'code' in error && error.code === code;
}

export const POST: RequestHandler = async ({ request }) => {
	try {
		const { action, path, bib, text, revision } = (await request.json()) as Record<string, unknown>;
		if (typeof path !== 'string' || !path.endsWith('.typdoc') || !isBibPath(bib))
			return new Response('Enter a relative .bib path.', { status: 400 });
		const workspace = await openWorkspace();
		if ((await workspace.metadata(path)).kind !== 'file') throw new Error();
		const files = workspaceFiles(workspace);
		const file = join(dirname(path), bib);
		// A link must not lead to another type of file.
		const check = async () => {
			if (!/\.bib$/i.test(await workspace.locate(file))) throw new Error();
		};

		const read = async () => {
			await check();
			return json(await files.read(file), { headers });
		};

		if (action === 'open') return await read();
		if (action === 'select') {
			try {
				return await read();
			} catch (error) {
				if (!hasCode(error, 'ENOENT')) throw error;
			}
			try {
				await files.create(file);
			} catch (error) {
				if (!hasCode(error, 'EEXIST')) throw error;
			}
			return await read();
		}
		if (action === 'save' && typeof text === 'string' && typeof revision === 'string') {
			await check();
			return json(await files.save(file, text, revision), { headers });
		}
		return new Response(null, { status: 400 });
	} catch (error) {
		if (error instanceof FileError) return new Response(error.message, { status: error.status });
		if (error instanceof RevisionConflict)
			return new Response('The BibTeX file changed on disk. Copy your edits before reloading it.', {
				status: 409
			});
		if (error instanceof DocumentBusy)
			return new Response('The BibTeX file is being saved elsewhere. Try again.', { status: 409 });
		return new Response(
			'Cannot access this .bib file. Check its folder, encoding and permissions.',
			{
				status: 400
			}
		);
	}
};
