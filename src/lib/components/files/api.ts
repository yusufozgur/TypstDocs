import { request } from '#lib/request.js';
export async function requestFile<T = Record<string, never>>(
	action: string,
	path: string,
	fields: Record<string, unknown> = {}
): Promise<T> {
	const response = await request('/api/files', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ action, path, ...fields })
	});
	if (!response.ok) throw new Error((await response.text()) || 'File request failed.');
	return (await response.json()) as T;
}
