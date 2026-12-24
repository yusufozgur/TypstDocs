import { crc32, deflateRawSync } from 'node:zlib';

const version = 20;
const utf8Names = 0x0800;
const deflated = 8;

function timestamp(date: Date) {
	const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
	const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
	return [time, day];
}

function record(signature: number, shorts: number[], longs: number[], rest: number[]) {
	const bytes = Buffer.alloc(4 + 2 * shorts.length + 4 * longs.length + 2 * rest.length);
	let offset = bytes.writeUInt32LE(signature);
	for (const value of shorts) offset = bytes.writeUInt16LE(value, offset);
	for (const value of longs) offset = bytes.writeUInt32LE(value, offset);
	for (const value of rest) offset = bytes.writeUInt16LE(value, offset);
	return bytes;
}

// Packs files into a zip archive. Names are relative paths with forward slashes.
export function zip(files: Map<string, Buffer>, date = new Date()) {
	const [time, day] = timestamp(date);
	const entries: Buffer[] = [];
	const directory: Buffer[] = [];
	let offset = 0;
	for (const [path, data] of files) {
		const name = Buffer.from(path);
		const content = deflateRawSync(data);
		const shared = [version, utf8Names, deflated, time, day];
		const sizes = [crc32(data), content.length, data.length];
		const entry = Buffer.concat([
			record(0x04034b50, shared, sizes, [name.length, 0]),
			name,
			content
		]);
		// The extra field, comment, disk number and attributes stay empty.
		const place = Buffer.alloc(4);
		place.writeUInt32LE(offset);
		directory.push(
			record(0x02014b50, [version, ...shared], sizes, [name.length, 0, 0, 0, 0, 0, 0]),
			place,
			name
		);
		entries.push(entry);
		offset += entry.length;
	}
	const size = directory.reduce((sum, bytes) => sum + bytes.length, 0);
	const end = record(0x06054b50, [0, 0, files.size, files.size], [size, offset], [0]);
	return Buffer.concat([...entries, ...directory, end]);
}
