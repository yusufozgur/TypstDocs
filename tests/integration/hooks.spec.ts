import { expect, test } from 'vitest';
import { handle } from '../../src/hooks.server.js';

const origin = 'http://localhost';
const json = { origin, 'content-type': 'application/json' };

test.each([
	['POST', '/api/files', json, 200],
	['POST', '/api/files', { ...json, origin: 'http://example.com' }, 403],
	['POST', '/api/files', { 'content-type': 'application/json' }, 403],
	['POST', '/api/files', { ...json, 'content-type': 'text/plain' }, 403],
	['POST', '/api/files', { ...json, 'content-type': 'application/octet-stream' }, 403],
	['POST', '/api/upload', { ...json, 'content-type': 'application/octet-stream' }, 200],
	['POST', '/api/upload', { ...json, 'content-type': 'text/plain' }, 403],
	['DELETE', '/api/later', {}, 403],
	['GET', '/api/files', {}, 200]
])('answers %s %s with headers %o', async (method, id, headers, status) => {
	const url = new URL(id, origin);
	const event = { request: new Request(url, { method, headers }), url, route: { id } };
	const response = await handle({
		event: event as unknown as Parameters<typeof handle>[0]['event'],
		resolve: () => Promise.resolve(new Response())
	});
	expect(response.status).toBe(status);
});
