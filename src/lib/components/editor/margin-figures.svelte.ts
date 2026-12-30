// A personal view setting shared by all panes. It never affects the manuscript.
class MarginView {
	aside = $state(false);

	constructor(private key: string) {}

	load() {
		try {
			this.aside = localStorage.getItem(this.key) === 'margin';
		} catch {
			/* Storage can be disabled. */
		}
	}

	toggle() {
		this.aside = !this.aside;
		try {
			localStorage.setItem(this.key, this.aside ? 'margin' : 'inline');
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const figureView = new MarginView('typstdocs.figures');
export const footnoteView = new MarginView('typstdocs.footnotes');

// What can be in the margin, apart from cards.
export const marginItems = 'figure[data-kind="figure"], .margin-note';

// CSS places each figure and footnote beside its position in the text. Shift those that would
// overlap.
export function stackMargin(root: HTMLElement) {
	const items = [...root.querySelectorAll<HTMLElement>(marginItems)];
	function layout() {
		for (const item of items) item.style.removeProperty('--shift');
		const boxes = items.map((item) =>
			getComputedStyle(item).position === 'absolute' ? item.getBoundingClientRect() : undefined
		);
		let end = -Infinity;
		boxes.forEach((box, i) => {
			if (!box) return;
			const shift = Math.max(0, end - box.top);
			if (shift) items[i].style.setProperty('--shift', shift + 'px');
			end = box.bottom + shift + 16;
		});
	}
	// Cards beside the text measure these places before the observer runs.
	layout();
	const observer = new ResizeObserver(layout);
	for (const element of [root, ...items]) observer.observe(element);
	return () => {
		observer.disconnect();
		for (const item of items) item.style.removeProperty('--shift');
	};
}
