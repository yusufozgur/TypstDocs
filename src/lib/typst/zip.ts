import type { Bytes } from '../paths.js';

const version = 20;
const utf8Names = 0x0800;
const deflated = 8;

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
	for (let i = 0; i < 8; i++) byte = byte & 1 ? (byte >>> 1) ^ 0xedb88320 : byte >>> 1;
	return byte;
});

function crc32(data: Bytes) {
	let crc = ~0;
	for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return ~crc >>> 0;
}

async function deflate(data: Bytes) {
	const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

function timestamp(date: Date) {
	const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
	const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
	return [time, day];
}

function record(signature: number, shorts: number[], longs: number[], rest: number[]) {
	const bytes = new Uint8Array(4 + 2 * shorts.length + 4 * longs.length + 2 * rest.length);
	const view = new DataView(bytes.buffer);
	let offset = 0;
	const write = (size: 2 | 4, value: number) => {
		if (size === 2) view.setUint16(offset, value, true);
		else view.setUint32(offset, value, true);
		offset += size;
	};
	write(4, signature);
	for (const value of shorts) write(2, value);
	for (const value of longs) write(4, value);
	for (const value of rest) write(2, value);
	return bytes;
}

function sizeOf(parts: Bytes[]) {
	return parts.reduce((sum, bytes) => sum + bytes.length, 0);
}

// Packs files into a zip archive. Names are relative paths with forward slashes.
export async function zip(files: Map<string, Bytes>, date = new Date()) {
	const [time, day] = timestamp(date);
	const entries: Bytes[] = [];
	const directory: Bytes[] = [];
	let offset = 0;
	for (const [path, data] of files) {
		const name = new TextEncoder().encode(path);
		const content = await deflate(data);
		const shared = [version, utf8Names, deflated, time, day];
		const sizes = [crc32(data), content.length, data.length];
		const entry = [record(0x04034b50, shared, sizes, [name.length, 0]), name, content];
		// The extra field, comment, disk number and attributes stay empty.
		const place = new Uint8Array(4);
		new DataView(place.buffer).setUint32(0, offset, true);
		directory.push(
			record(0x02014b50, [version, ...shared], sizes, [name.length, 0, 0, 0, 0, 0, 0]),
			place,
			name
		);
		entries.push(...entry);
		offset += sizeOf(entry);
	}
	const counts = [0, 0, files.size, files.size];
	const end = record(0x06054b50, counts, [sizeOf(directory), offset], [0]);
	return new Blob([...entries, ...directory, end], { type: 'application/zip' });
}
