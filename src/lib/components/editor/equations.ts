import type { Editor } from '@tiptap/core';

export function renderEquations(editor: Editor) {
	const equations: { element: HTMLElement; source: string }[] = [];
	editor.state.doc.descendants((node, pos) => {
		if (node.type.name !== 'equation' && node.type.name !== 'inlineEquation') return;
		const element = editor.view.nodeDOM(pos);
		if (element instanceof HTMLElement)
			equations.push({ element, source: String(node.attrs.source) });
	});
	if (!equations.length) return;
	const abort = new AbortController();
	const urls: string[] = [];
	async function render() {
		for (const { element, source } of equations) {
			if (abort.signal.aborted) return;
			try {
				const response = await fetch('/api/publish?format=svg', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ source }),
					signal: abort.signal
				});
				if (!response.ok) throw new Error('Invalid equation');
				const blob = await response.blob();
				if (abort.signal.aborted) return;
				const img = new Image();
				img.src = URL.createObjectURL(blob);
				urls.push(img.src);
				img.alt = source;
				element.replaceChildren(img);
			} catch {
				if (!abort.signal.aborted) element.textContent = 'Check equation syntax';
			}
		}
	}
	const timer = setTimeout(() => void render(), 350);
	return () => {
		clearTimeout(timer);
		abort.abort();
		urls.forEach((url) => URL.revokeObjectURL(url));
	};
}
