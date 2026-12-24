import type { Bytes } from '../paths.js';
import type { Compile } from '../typst/publish.js';

// The functions of typst-web/lib.rs.
type Compiler = {
	memory: WebAssembly.Memory;
	reserve: (length: number) => number;
	add_font: (pointer: number, length: number) => void;
	add_file: (name: number, nameLength: number, data: number, length: number) => void;
	clear_files: () => void;
	compile: (format: number) => number;
	output_pointer: () => number;
	output_length: () => number;
};

const formats = { pdf: 0, svg: 1, html: 2 };
let folder = '';
let download: Promise<{ module: WebAssembly.Module; fonts: Bytes[] }> | undefined;
let compiler: Promise<Compiler> | undefined;

async function get(name: string) {
	const response = await fetch(folder + name);
	if (!response.ok) throw new Error('Cannot download ' + name);
	return response;
}

function fetchTypst() {
	return (download ??= (async () => {
		const names = (await (await get('fonts.json')).json()) as string[];
		const [module, ...fonts] = await Promise.all([
			WebAssembly.compileStreaming(get('typst.wasm')),
			...names.map(async (name) => new Uint8Array(await (await get(name)).arrayBuffer()))
		]);
		return { module, fonts };
	})().catch((error: unknown) => {
		// The next request tries again.
		download = compiler = undefined;
		throw error;
	}));
}

// Copies bytes into the compiler, which takes ownership of them.
function put({ memory, reserve }: Compiler, bytes: Bytes): [number, number] {
	const pointer = reserve(bytes.length);
	new Uint8Array(memory.buffer, pointer, bytes.length).set(bytes);
	return [pointer, bytes.length];
}

async function start() {
	const { module, fonts } = await fetchTypst();
	const instance = await WebAssembly.instantiate(module);
	const typst = instance.exports as unknown as Compiler;
	for (const font of fonts) typst.add_font(...put(typst, font));
	return typst;
}

export function loadTypst(from: string) {
	folder = from;
	compiler = start();
	compiler.catch(() => {});
}

export const compileTypst: Compile = async (format, source, files, { signal }) => {
	let typst: Compiler;
	try {
		typst = await (compiler ??= start());
	} catch {
		throw Object.assign(new Error(), {
			stderr: 'error: cannot download Typst. Check your connection and try again.'
		});
	}
	signal.throwIfAborted();
	const encode = (text: string) => new TextEncoder().encode(text);
	try {
		typst.clear_files();
		for (const [path, bytes] of files)
			typst.add_file(...put(typst, encode(path)), ...put(typst, bytes));
		typst.add_file(...put(typst, encode('main.typ')), ...put(typst, encode(source)));
		const worked = typst.compile(formats[format]);
		const output = new Uint8Array(
			typst.memory.buffer,
			typst.output_pointer(),
			typst.output_length()
		).slice();
		if (worked) return output;
		throw Object.assign(new Error(), { stderr: new TextDecoder().decode(output) });
	} catch (error) {
		// A crash leaves the compiler unusable.
		if (error instanceof WebAssembly.RuntimeError) compiler = undefined;
		throw error;
	}
};
