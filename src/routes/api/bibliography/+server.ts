import { json } from '@sveltejs/kit';
import { lstat, readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { publish, revision, RevisionConflict } from '#lib/server/file-revisions.js';
import { DocumentBusy, withFileLock } from '#lib/server/locks.js';
import { openWorkspace } from '#lib/server/workspace.js';
import type { RequestHandler } from './$types';

const limit = 1024 * 1024;
const headers = { 'Cache-Control': 'no-store' };

export const POST: RequestHandler = async ({ request, url }) => {
	if (
		request.headers.get('origin') !== url.origin ||
		request.headers.get('content-type') !== 'application/json'
	)
		return new Response(null, { status: 403 });
	try {
		const {
			action,
			path,
			bib,
			text,
			revision: expected
		} = (await request.json()) as Record<string, unknown>;
		if (
			typeof path !== 'string' ||
			!path.endsWith('.typdoc') ||
			typeof bib !== 'string' ||
			!bib.toLowerCase().endsWith('.bib') ||
			isAbsolute(bib) ||
			/^[a-z]:|[\\\0\r\n]/i.test(bib)
		)
			return new Response('Enter a relative .bib path.', { status: 400 });
		const workspace = await openWorkspace();
		if ((await workspace.metadata(path)).kind !== 'file') throw new Error();
		const relativePath = join(dirname(path), bib);
		const candidate = join(await workspace.locate(dirname(relativePath)), basename(relativePath));

		async function resolveFile() {
			const file = await workspace.locate(relativePath);
			const info = await lstat(file);
			if (!file.toLowerCase().endsWith('.bib') || !info.isFile() || info.size > limit)
				throw new Error();
			return file;
		}
		async function snapshot() {
			const bytes = await readFile(await resolveFile());
			if (bytes.length > limit) throw new Error();
			return json(
				{
					text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
					revision: revision(bytes)
				},
				{ headers }
			);
		}

		if (action === 'open') return await snapshot();
		if (action === 'select') {
			try {
				return await snapshot();
			} catch (error) {
				if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
			}
			try {
				await publish(candidate, Buffer.alloc(0));
			} catch (error) {
				if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
			}
			return await snapshot();
		}
		if (action === 'save' && typeof text === 'string' && typeof expected === 'string') {
			const bytes = Buffer.from(text);
			if (bytes.length > limit)
				return new Response('BibTeX files are limited to 1 MiB.', { status: 413 });
			const file = await resolveFile();
			await withFileLock(file, async () => {
				if ((await resolveFile()) !== file) throw new RevisionConflict();
				await publish(file, bytes, expected);
			});
			return json({ revision: revision(bytes) }, { headers });
		}
		return new Response(null, { status: 400 });
	} catch (error) {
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
