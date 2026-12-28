import { FileError } from '../files.js';
import { RevisionConflict } from './file-revisions.js';
import { DocumentBusy } from './locks.js';

// Explains to the author why a request for a workspace file failed.
export function refuse(error: unknown) {
	if (error instanceof FileError) return new Response(error.message, { status: error.status });
	if (error instanceof RevisionConflict)
		return new Response('File changed on disk. Your edits are still here.', { status: 409 });
	if (error instanceof DocumentBusy)
		return new Response('An editor is using this file or folder. Close it and try again.', {
			status: 409
		});
	if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
		return new Response('That name already exists.', { status: 409 });
	return new Response('Cannot access this workspace entry. Check its path and permissions.', {
		status: 400
	});
}
