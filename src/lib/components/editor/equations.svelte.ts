import { request as send } from '#lib/request.js';
import type { NodeViewConstructor } from '@tiptap/pm/view';
import { SvelteMap } from 'svelte/reactivity';
import { referenceButton } from './heading-references.js';

type Rendering = { url: string; problem: string };

// Rendered equations by layout and source.
const cache = new SvelteMap<string, Rendering>();
// Nothing displays pending requests, so they need no reactivity.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const pending = new Map<string, Promise<Rendering>>();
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

export function problemOf(source: string, block: boolean) {
	if (!source.trim()) return 'Enter an equation';
	return cache.get(keyOf(source, block))?.problem ?? '';
}

async function request(source: string, block: boolean): Promise<Rendering> {
	if (running < 2) running++;
	else await new Promise<void>((resolve) => waiting.push(resolve));
	try {
		const response = await send('/api/publish?format=svg', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ source, block })
		});
		if (!response.ok && response.status !== 400 && response.status !== 422)
			throw new Error('Equation service unavailable');
		const text = await response.text();
		return response.ok
			? { url: 'data:image/svg+xml,' + encodeURIComponent(text), problem: '' }
			: { url: '', problem: text || 'Invalid equation' };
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
	const rendering = await result;
	if (cache.size >= limit) cache.delete(cache.keys().next().value!);
	cache.set(key, rendering);
	return rendering;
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

// Keeps the last valid rendering visible until the next one is ready. Invalid math also
// shows its problem, which CSS displays instead of the rendering once the author moves on.
// Blocks offer a reference to themselves.
export const equationView =
	(refer: (id: string) => void): NodeViewConstructor =>
	(initial) => {
		const block = initial.type.name === 'equation';
		const dom = document.createElement(block ? 'div' : 'span');
		dom.dataset.kind = initial.type.name;
		let id = String(initial.attrs.id);
		let source = String(initial.attrs.source);
		const button = block ? referenceButton('equation', () => id, refer) : undefined;
		let drawing = false;
		let destroyed = false;
		let retry: ReturnType<typeof setTimeout> | undefined;

		function fill(...content: (Node | string)[]) {
			dom.replaceChildren(...content, ...(button ? [button] : []));
		}

		async function show(current: string) {
			if (!current.trim()) {
				fill(block ? 'Enter an equation' : 'Enter math');
				return;
			}
			const { url, problem } = await render(current, block);
			const image = problem ? dom.querySelector('img') : await createImage(url, current);
			if (destroyed) return;
			if (!problem) return fill(...(image ? [image] : []));
			const message = document.createElement('span');
			message.className = 'problem';
			message.textContent = problem.split('\n')[0];
			fill(...(image ? [image] : []), message);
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
				if (!dom.querySelector('img')) fill('Could not render this equation');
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
				id = String(next.attrs.id);
				if (source !== next.attrs.source) {
					source = String(next.attrs.source);
					void draw();
				}
				return true;
			},
			// The button handles its own clicks and drags. Drops on it belong to the page.
			stopEvent: ({ type, target }) =>
				!!button &&
				target instanceof Node &&
				button.contains(target) &&
				!/^drag(enter|over|leave)$|^drop$/.test(type),
			ignoreMutation: () => true,
			destroy() {
				destroyed = true;
				clearTimeout(retry);
			}
		};
	};
