import type { Editor } from '@tiptap/core';
import type { Section } from './extensions.js';

export function renderEquations(host: HTMLElement, editor: Editor, sections: Section[]) {
	const list = Array.from(host.querySelectorAll<HTMLElement>('[data-kind="equation"]'));
	if (!list.length) return;
	const abort = new AbortController();
	const urls: string[] = [];
	const renderEquations = async () => {
		for (const el of list) {
			const section = sections.find((item) => item.id === el.dataset.id);
			if (!section) continue;
			const mathNode = editor.state.doc.nodeAt(section.position);
			if (!mathNode) continue;
			try {
				const res = await fetch('/api/publish?format=svg', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ source: String(mathNode.attrs.source) }),
					signal: abort.signal
				});
				if (!res.ok) throw new Error();
				const blob = await res.blob();
				if (abort.signal.aborted) return;
				const img = new Image();
				img.src = URL.createObjectURL(blob);
				urls.push(img.src);
				img.alt = String(mathNode.attrs.source);
				el.replaceChildren(img);
			} catch {
				if (!abort.signal.aborted) el.textContent = 'Check equation syntax';
			}
		}
	};
	const timer = setTimeout(() => void renderEquations(), 350);
	return () => {
		clearTimeout(timer);
		abort.abort();
		urls.forEach((url) => URL.revokeObjectURL(url));
	};
}
