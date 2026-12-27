import { requestJson } from '#lib/request.js';
import type { TypDoc } from '#lib/document/schema.js';

export interface Snapshot {
	document: TypDoc;
	revision: string;
	token?: string;
}

export function requestDocument<T = Snapshot>(
	action: string,
	path: string,
	fields: Record<string, unknown> = {}
) {
	return requestJson<T>('/api/document', { action, path, ...fields }, 'Document request failed.', {
		keepalive: action === 'close'
	});
}
