// Serves dist/web below /TypstDocs/, as GitHub Pages does.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const root = process.argv[3] ?? join(import.meta.dirname, '../dist/web');
const base = '/TypstDocs/';
const port = Number(process.argv[2] ?? 4174);
const types: Record<string, string> = {
	'.css': 'text/css',
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.json': 'application/json',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.wasm': 'application/wasm',
	'.webmanifest': 'application/manifest+json',
	'.woff2': 'font/woff2'
};

createServer((request, response) => {
	const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
	let file = join(root, normalize('/' + path.slice(base.length)));
	try {
		if (!path.startsWith(base)) throw new Error('Outside the site');
		if (statSync(file).isDirectory()) file = join(file, 'index.html');
		statSync(file);
	} catch {
		response.writeHead(404).end();
		return;
	}
	const type = types[extname(file)] ?? 'application/octet-stream';
	response.writeHead(200, { 'Content-Type': type });
	createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + base));
