import type { NodeViewConstructor } from '@tiptap/pm/view';
import { SvelteMap } from 'svelte/reactivity';

// Rendered equations by layout and source. An empty string marks invalid math.
const cache = new SvelteMap<string, string>();
// Nothing displays pending requests, so they need no reactivity.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const pending = new Map<string, Promise<string>>();
const limit = 500;
// Typst's default text size in points, which the equation service uses.
const renderedSize = 11;

// Leave browser connections free for saving. The newest request runs first
// so that typing stays responsive while a long manuscript loads.
const waiting: (() => void)[] = [];
let running = 0;

function keyOf(source: string, block: boolean) {
	return (block ? 'block:' : 'inline:') + source;
}

export function isInvalid(source: string, block: boolean) {
	return !source.trim() || cache.get(keyOf(source, block)) === '';
}

async function request(source: string, block: boolean) {
	if (running < 2) running++;
	else await new Promise<void>((resolve) => waiting.push(resolve));
	try {
		const response = await fetch('/api/publish?format=svg', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ source, block })
		});
		if (!response.ok && response.status !== 400 && response.status !== 422)
			throw new Error('Equation service unavailable');
		return response.ok ? 'data:image/svg+xml,' + encodeURIComponent(await response.text()) : '';
	} finally {
		const next = waiting.pop();
		if (next) next();
		else running--;
	}
}

async function render(source: string, block: boolean) {
	const key = keyOf(source, block);
	const cached = cache.get(key);
	if (cached !== undefined) return cached;
	let result = pending.get(key);
	if (!result) {
		result = request(source, block).finally(() => pending.delete(key));
		pending.set(key, result);
	}
	const url = await result;
	if (cache.size >= limit) cache.delete(cache.keys().next().value!);
	cache.set(key, url);
	return url;
}

async function createImage(url: string, source: string) {
	const image = new Image();
	image.src = url;
	image.alt = source;
	// Scale the equation with the surrounding text.
	const width = /%20width%3D%22([\d.]+)pt%22/u.exec(url)?.[1];
	if (width) image.style.width = Number(width) / renderedSize + 'em';
	await image.decode().catch(() => {});
	return image;
}

// Keeps the last valid rendering visible until the next one is ready.
export const equationView: NodeViewConstructor = (initial) => {
	const block = initial.type.name === 'equation';
	const dom = document.createElement(block ? 'div' : 'span');
	dom.dataset.kind = initial.type.name;
	let source = String(initial.attrs.source);
	let drawing = false;
	let destroyed = false;
	let retry: ReturnType<typeof setTimeout> | undefined;

	async function show(current: string) {
		if (!current.trim()) {
			dom.textContent = block ? 'Enter an equation' : 'Enter math';
			return;
		}
		const url = await render(current, block);
		const image = url && (await createImage(url, current));
		if (destroyed) return;
		dom.toggleAttribute('data-invalid', !image);
		if (image) dom.replaceChildren(image);
		else if (!dom.querySelector('img')) dom.textContent = 'Check equation syntax';
	}

	async function draw() {
		if (drawing) return;
		drawing = true;
		clearTimeout(retry);
		try {
			let current: string;
			do {
				current = source;
				await show(current);
			} while (!destroyed && current !== source);
		} catch {
			if (destroyed) return;
			if (!dom.querySelector('img')) dom.textContent = 'Could not render this equation';
			retry = setTimeout(() => void draw(), 3000);
		} finally {
			drawing = false;
		}
	}
	void draw();

	return {
		dom,
		update(next) {
			if (next.type !== initial.type) return false;
			if (source !== next.attrs.source) {
				source = String(next.attrs.source);
				void draw();
			}
			return true;
		},
		ignoreMutation: () => true,
		destroy() {
			destroyed = true;
			clearTimeout(retry);
		}
	};
};
