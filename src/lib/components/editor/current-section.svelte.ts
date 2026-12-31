import type { EditorView } from '@tiptap/pm/view';
import type { Section } from './extensions.js';
import { isSection } from './page-outline.svelte.js';

function elementOf(view: EditorView, { kind, position }: Section) {
	// The position of a heading is the start of its text.
	const element = view.nodeDOM(kind === 'heading' ? position - 1 : position);
	return element instanceof HTMLElement ? element : undefined;
}

// Follows which section the author sees while the pane scrolls.
export class CurrentSection {
	// The position of the section. Undefined above the first one.
	position = $state<number>();
	// The size of the pane.
	width = $state(0);
	height = $state(0);
	private measure = () => {};
	// The section of the latest jump. It stays current until the pane scrolls, also if the next
	// one starts above the middle.
	private target?: { element: HTMLElement; scrollTop: number };

	// Measures again whenever the pane scrolls or something in it changes size.
	follow(pane: HTMLElement, view: EditorView, sections: Section[]) {
		this.measure = () => {
			this.width = pane.clientWidth;
			this.height = pane.clientHeight;
			// Hidden panes have no size.
			if (!pane.clientHeight || !view.dom.getClientRects().length) return;
			this.position = this.find(pane, view, sections.filter(isSection));
		};
		const measure = () => this.measure();
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(pane);
		observer.observe(view.dom);
		pane.addEventListener('scroll', measure, { passive: true });
		return () => {
			observer.disconnect();
			pane.removeEventListener('scroll', measure);
		};
	}

	private find(pane: HTMLElement, view: EditorView, sections: Section[]) {
		if (this.target && this.target.scrollTop !== pane.scrollTop) this.target = undefined;
		const line = this.line(pane);
		let current: number | undefined;
		for (const section of sections) {
			const element = elementOf(view, section);
			// Headings in a collapsed section have no place on the page.
			if (!element?.getClientRects().length) continue;
			if (element === this.target?.element) return section.position;
			if (element.getBoundingClientRect().top <= line) current = section.position;
			else if (!this.target) break;
		}
		return current;
	}

	// The last section that starts above the middle of the visible page is the current one.
	private line(pane: HTMLElement) {
		return (this.top(pane) + pane.getBoundingClientRect().bottom) / 2;
	}

	private top(pane: HTMLElement) {
		const toolbar = pane.querySelector('.top');
		return (toolbar ?? pane).getBoundingClientRect()[toolbar ? 'bottom' : 'top'];
	}

	// Scrolls the section to the top of the pane, as far as possible.
	show(pane: HTMLElement, view: EditorView, section: Section) {
		const element = elementOf(view, section);
		if (!element) return;
		pane.scrollTop += element.getBoundingClientRect().top - this.top(pane) - 16;
		this.target = { element, scrollTop: pane.scrollTop };
		this.measure();
	}
}
