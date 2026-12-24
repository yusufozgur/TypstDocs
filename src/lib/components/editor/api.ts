import { request } from '#lib/request.js';
import type { TypDoc } from '#lib/document/schema.js';
export interface Snapshot {
	document: TypDoc;
	revision: string;
	token?: string;
}
export async function requestDocument<T = Snapshot>(
	action: string,
	path: string,
	fields: Record<string, unknown> = {}
): Promise<T> {
	const response = await request('/api/document', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ action, path, ...fields }),
		keepalive: action === 'close'
	});
	if (!response.ok) throw new Error((await response.text()) || 'Document request failed.');
	return (await response.json()) as T;
}
