import { requestJson } from '#lib/request.js';

export function requestFile<T = Record<string, never>>(
	action: string,
	path: string,
	fields: Record<string, unknown> = {}
) {
	return requestJson<T>('/api/files', { action, path, ...fields }, 'File request failed.');
}
