import {
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	rm,
	symlink,
	writeFile,
	stat,
	chmod
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect, onTestFinished } from 'vitest';
import { documents, RevisionConflict } from '../../src/lib/server/documents.js';
import { openWorkspace } from '../../src/lib/server/workspace.js';

const path = 'papers/one.typdoc';
async function setup() {
	const base = await mkdtemp(join(tmpdir(), 'typstdocs-'));
	onTestFinished(() => rm(base, { recursive: true, force: true }));
	const root = join(base, 'workspace');
	const folder = join(root, 'papers');
	await mkdir(folder, { recursive: true });
	return { store: documents(await openWorkspace(root)), root, folder, file: join(root, path) };
}

test('creates and replaces a manuscript, preserving permissions and returning its disk revision', async () => {
	const { store, file, folder } = await setup();
	const blank = await store.create(path);
	expect(await store.load(path)).toEqual(blank);
	await chmod(file, 0o640);
	blank.document.metadata.title = 'Işık λ';
	const revision = await store.save(path, blank.document, blank.revision);
	expect(revision).not.toBe(blank.revision);
	expect(await store.load(path)).toEqual({ document: blank.document, revision });
	expect((await stat(file)).mode & 0o777).toBe(0o640);
	expect(await readdir(folder)).toEqual(['one.typdoc']);
});

test('creation never clobbers existing files and failed saves leave no temporary files', async () => {
	const { store, file, folder } = await setup();
	const { document, revision } = await store.create(path);
	await writeFile(file, 'external edit');
	await expect(store.create(path)).rejects.toMatchObject({ code: 'EEXIST' });
	await expect(store.save(path, document, revision)).rejects.toBeInstanceOf(RevisionConflict);
	expect(await readFile(file, 'utf8')).toBe('external edit');
	expect(await readdir(folder)).toEqual(['one.typdoc']);
});

test('only one competing change based on the same revision can succeed', async () => {
	const { store, root } = await setup();
	const other = documents(await openWorkspace(root));
	const { document, revision } = await store.create(path);
	const results = await Promise.allSettled(
		[store, other].map((s, i) => {
			const copy = structuredClone(document);
			copy.metadata.title = String(i);
			return s.save(path, copy, revision);
		})
	);
	expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
	expect(results.find((r) => r.status === 'rejected')?.reason).toBeInstanceOf(RevisionConflict);
	expect((await store.load(path)).document.metadata.title).toBe(
		String(results.findIndex((r) => r.status === 'fulfilled'))
	);
});

test('rejects invalid changes and never recreates a deleted manuscript', async () => {
	const { store, file } = await setup();
	const original = await store.create(path);
	const changed = structuredClone(original.document);
	changed.content.content = [];
	await expect(store.save(path, changed, original.revision)).rejects.toThrow();
	expect(await store.load(path)).toEqual(original);
	await rm(file);
	await expect(store.save(path, original.document, original.revision)).rejects.toMatchObject({
		code: 'ENOENT'
	});
});

test('does not repair malformed, unsupported or invalid UTF-8 files on load', async () => {
	const { store, file } = await setup();
	for (const bytes of [Buffer.from('{'), Buffer.from('{"schemaVersion":2}'), Buffer.from([255])]) {
		await writeFile(file, bytes);
		await expect(store.load(path)).rejects.toThrow();
		expect(await readFile(file)).toEqual(bytes);
	}
});

test('rejects escaping paths and incorrect extensions', async () => {
	const { store, root } = await setup();
	await symlink('..', join(root, 'escape'), 'dir');
	for (const invalid of ['../a.typdoc', 'escape/a.typdoc', join(root, 'a.typdoc'), 'other.txt']) {
		await expect(store.create(invalid)).rejects.toThrow();
	}
});
