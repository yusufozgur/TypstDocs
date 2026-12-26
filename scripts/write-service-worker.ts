// Lists the files of the browser version in its service worker.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? join(import.meta.dirname, '../dist/web');
const target = join(root, 'service-worker.js');
const files = Object.fromEntries(
	readdirSync(root, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name))
		.filter((file) => file !== target)
		.sort()
		.map((file) => {
			const bytes = readFileSync(file);
			const hash = createHash('sha256').update(bytes).digest('base64');
			return [relative(root, file), { hash, size: bytes.length }];
		})
);
const list = JSON.stringify(files);
const source = readFileSync(target, 'utf8');
const version = createHash('sha256')
	.update(source + list)
	.digest('hex')
	.slice(0, 16);
writeFileSync(
	target,
	source.replace('files = FILES', () => 'files = ' + list).replace("'VERSION'", "'" + version + "'")
);
