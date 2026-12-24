import { inflateRawSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { projectPaths } from '../../src/lib/typst/project.js';
import { zip } from '../../src/lib/typst/zip.js';

test('keeps relative paths and moves files from parent folders into the project', () => {
	const place = projectPaths();
	expect(place('figures/a.png')).toBe('figures/a.png');
	expect(place('./figures/../figures/a.png')).toBe('figures/a.png');
	expect(place('../figures/a.png')).toBe('figures/a-2.png');
	expect(place('../../Figures/A.png')).toBe('Figures/A-3.png');
	expect(place('../../shared/refs.bib')).toBe('shared/refs.bib');
	expect(place('../figures/a.png')).toBe('figures/a-2.png');
});

test('packs files that the central directory points to', async () => {
	const files = new Map([
		['main.typ', Buffer.from('= λ\n'.repeat(50))],
		['figures/größe.svg', Buffer.from('<svg/>')],
		['empty.bib', Buffer.alloc(0)]
	]);
	const archive = Buffer.from(await (await zip(files)).arrayBuffer());
	const end = archive.length - 22;
	expect(archive.readUInt32LE(end)).toBe(0x06054b50);
	expect(archive.readUInt16LE(end + 10)).toBe(3);
	let at = archive.readUInt32LE(end + 16);
	const read = new Map<string, Buffer>();
	while (at < end) {
		expect(archive.readUInt32LE(at)).toBe(0x02014b50);
		const size = archive.readUInt32LE(at + 20);
		const length = archive.readUInt16LE(at + 28);
		const entry = archive.readUInt32LE(at + 42);
		expect(archive.readUInt32LE(entry)).toBe(0x04034b50);
		const start = entry + 30 + length;
		read.set(
			archive.toString('utf8', at + 46, at + 46 + length),
			inflateRawSync(archive.subarray(start, start + size))
		);
		at += 46 + length;
	}
	expect(read).toEqual(files);
});
