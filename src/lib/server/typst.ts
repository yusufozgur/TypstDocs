import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { Compile } from '../typst/publish.js';
import { openWorkspace } from './workspace.js';

let running = 0;
const waiting: (() => void)[] = [];

async function acquireCompiler() {
	if (running < 2) running++;
	else await new Promise<void>((resolve) => waiting.push(resolve));
}

function releaseCompiler() {
	const next = waiting.shift();
	if (next) next();
	else running--;
}

// Compiles in a temporary folder with the Typst program.
export const compileTypst: Compile = async (
	format,
	source,
	files,
	{ signal, systemFonts = true }
) => {
	await acquireCompiler();
	let cwd: string | undefined;
	try {
		signal.throwIfAborted();
		cwd = await mkdtemp(join(tmpdir(), 'typstdocs-build-'));
		for (const [path, bytes] of files) {
			await mkdir(join(cwd, dirname(path)), { recursive: true });
			await writeFile(join(cwd, path), bytes);
		}
		await writeFile(join(cwd, 'main.typ'), source);
		const name = 'main.' + format;
		await promisify(execFile)(
			'typst',
			[
				'compile',
				'--root',
				'.',
				...(systemFonts ? [] : ['--ignore-system-fonts']),
				...(format === 'html' ? ['--features', 'html'] : []),
				'main.typ',
				name
			],
			{ cwd, timeout: 15000, maxBuffer: 2 ** 24, signal }
		);
		return new Uint8Array(await readFile(join(cwd, name)));
	} finally {
		releaseCompiler();
		if (cwd) await rm(cwd, { recursive: true, force: true });
	}
};

export async function readAsset(path: string) {
	return new Uint8Array(await (await openWorkspace()).read(path));
}
