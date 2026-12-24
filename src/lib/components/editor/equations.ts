import type { Editor } from '@tiptap/core';

// Rendered equations by source. An empty string marks invalid math.
const cache = new Map<string, string>();
const limit = 500;

async function render(source: string, signal: AbortSignal) {
	const response = await fetch('/api/publish?format=svg', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ source }),
		signal
	});
	if (!response.ok && response.status !== 400 && response.status !== 422)
		throw new Error('Equation service unavailable');
	const url = response.ok ? 'data:image/svg+xml,' + encodeURIComponent(await response.text()) : '';
	if (cache.size >= limit) cache.delete(cache.keys().next().value!);
	cache.set(source, url);
}

function show(element: HTMLElement, source: string) {
	const url = cache.get(source);
	if (url === undefined) return false;
	if (!url) element.textContent = 'Check equation syntax';
	else if (element.querySelector('img')?.src !== url) {
		const img = new Image();
		img.src = url;
		img.alt = source;
		element.replaceChildren(img);
	}
	return true;
}

export function renderEquations(editor: Editor) {
	const missing: { element: HTMLElement; source: string }[] = [];
	editor.state.doc.descendants((node, pos) => {
		if (node.type.name !== 'equation' && node.type.name !== 'inlineEquation') return;
		const element = editor.view.nodeDOM(pos);
		const source = String(node.attrs.source);
		if (element instanceof HTMLElement && !show(element, source)) missing.push({ element, source });
	});
	if (!missing.length) return;
	const abort = new AbortController();
	async function load() {
		for (const { element, source } of missing) {
			try {
				if (!cache.has(source)) await render(source, abort.signal);
				if (abort.signal.aborted) return;
				show(element, source);
			} catch {
				if (abort.signal.aborted) return;
				element.textContent = 'Could not render this equation';
			}
		}
	}
	const timer = setTimeout(() => void load(), 350);
	return () => {
		clearTimeout(timer);
		abort.abort();
	};
}
