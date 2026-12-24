import { test, expect } from 'vitest';
import { mkdtemp, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseOptions } from '../../src/cli/options.js';

test('defaults to the launch directory and an available port', async () => {
	expect(await parseOptions([])).toEqual({ root: await realpath('.'), open: true, port: 0 });
});
test('selects the parent workspace for an existing document', async ({ onTestFinished }) => {
	const root = await mkdtemp(join(tmpdir(), 'typstdocs-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const name = 'my paper.typdoc';
	const file = join(root, name);
	await writeFile(file, '{}');
	expect(await parseOptions([file, '--port', '4200', '--no-open'])).toEqual({
		root: await realpath(root),
		document: name,
		open: false,
		port: 4200
	});
});
test.each([['--port', '0'], ['--port', '65536'], ['--port', '3.2'], ['package.json'], ['.', '.']])(
	'rejects invalid input %s',
	async (...args) => {
		await expect(parseOptions(args)).rejects.toThrow();
	}
);

test.each(['help', 'version'])(
	'supports both forms of --%s without opening a workspace',
	async (flag) => {
		for (const option of ['--' + flag, '-' + flag[0]]) {
			expect(await parseOptions([option, 'missing.typdoc'])).toBe(flag);
		}
	}
);

test('accepts the short port flag', async () => {
	expect(await parseOptions(['-p', '3000'])).toMatchObject({ port: 3000 });
});
