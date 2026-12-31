import { readFile } from 'node:fs/promises';
import { compileFromFile } from 'json-schema-to-typescript';
import { format, resolveConfig } from 'prettier';
import { test, expect } from 'vitest';

test('generated types match typdoc-v10.schema.json', async () => {
	const path = 'src/lib/document/typdoc.generated.d.ts';
	const source = await compileFromFile('schemas/typdoc-v10.schema.json', {
		ignoreMinAndMaxItems: true
	});
	const expected = await format(source, { ...(await resolveConfig(path)), filepath: path });
	expect(await readFile(path, 'utf8'), 'Run pnpm schema:generate').toBe(expected);
});
