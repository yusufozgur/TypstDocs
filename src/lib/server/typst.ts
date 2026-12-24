import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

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

export function describeFailure(error: unknown) {
	const { code, killed, stderr } = error as { code?: unknown; killed?: boolean; stderr?: string };
	if (code === 'ENOENT') return 'Typst is not installed or a file is missing.';
	if (killed) return 'Typesetting took too long.';
	const reasons = stderr?.match(/^error: .*/gmu);
	return reasons ? 'Typesetting failed. ' + reasons.join('\n') : 'Typesetting failed.';
}

// Compiles in a temporary folder. The callback stages files there and returns the source.
export async function compileTypst(
	format: 'pdf' | 'html' | 'svg',
	prepare: (folder: string) => string | Promise<string>,
	{ signal, systemFonts = true }: { signal: AbortSignal; systemFonts?: boolean }
) {
	await acquireCompiler();
	let cwd: string | undefined;
	try {
		signal.throwIfAborted();
		cwd = await mkdtemp(join(tmpdir(), 'typstdocs-build-'));
		await writeFile(join(cwd, 'main.typ'), await prepare(cwd));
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
			{ cwd, timeout: 15000, maxBuffer: 65536, signal }
		);
		return await readFile(join(cwd, name));
	} finally {
		releaseCompiler();
		if (cwd) await rm(cwd, { recursive: true, force: true });
	}
}
