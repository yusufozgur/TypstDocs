#!/usr/bin/env node
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { createServer, type RequestListener } from 'node:http';
import { once } from 'node:events';
import { parseOptions } from './options.js';

function openBrowser(url: string) {
	const command =
		process.platform === 'darwin'
			? 'open'
			: process.platform === 'win32'
				? 'explorer.exe'
				: 'xdg-open';
	const child = spawn(command, [url], { stdio: 'ignore' });
	const warn = () => console.warn('Open ' + url + ' in your browser.');
	child.once('error', warn);
	child.once('exit', (code) => {
		if (code !== 0) warn();
	});
	child.unref();
}

async function main() {
	const options = await parseOptions(process.argv.slice(2));
	if (options === 'help') {
		console.log(`TypstDocs — Academic writing workspace

Usage:
  typstdocs [path] [options]

Arguments:
  path               Directory or .typdoc file (default: current directory)

Options:
  -h, --help         Show this help message
  -p, --port <port>  HTTP port from 1 to 65535 (default: automatically assigned)
      --no-open      Do not open the browser automatically
  -v, --version      Print the TypstDocs version

Examples:
  typstdocs
  typstdocs ~/Research
  typstdocs paper.typdoc
  typstdocs --port 3000 --no-open`);
		return;
	}
	if (options === 'version') {
		const { version } = createRequire(import.meta.url)('../../package.json') as { version: string };
		console.log('TypstDocs', version);
		return;
	}
	process.env.TYPSTDOCS_WORKSPACE = options.root;
	process.env.TYPSTDOCS_DOCUMENT = options.document ?? '';
	// Load the adapter only after setting the server's private environment.
	const adapter = new URL('../handler.js', import.meta.url);
	const { handler } = (await import(adapter.href)) as { handler: RequestListener };
	const server = createServer(handler);
	server.listen(options.port, '127.0.0.1');
	await once(server, 'listening');
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('Missing HTTP address.');
	const url = 'http://127.0.0.1:' + address.port + '/';
	const shutdown = () => {
		server.close();
		setTimeout(() => server.closeAllConnections(), 5000).unref();
	};
	process.once('SIGINT', shutdown);
	process.once('SIGTERM', shutdown);
	console.log('Workspace:', options.root);
	if (options.document) console.log('Document:', options.document);
	console.log('TypstDocs:', url);
	if (options.open) openBrowser(url);
}

main().catch((error: unknown) => {
	console.error('TypstDocs:', error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
