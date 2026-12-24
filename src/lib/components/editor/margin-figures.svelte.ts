const key = 'typstdocs.figures';

// A personal view setting shared by all panes. It never affects the manuscript.
class FigureView {
	aside = $state(false);

	load() {
		try {
			this.aside = localStorage.getItem(key) === 'margin';
		} catch {
			/* Storage can be disabled. */
		}
	}

	toggle() {
		this.aside = !this.aside;
		try {
			localStorage.setItem(key, this.aside ? 'margin' : 'inline');
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const figureView = new FigureView();

// CSS places each figure beside its position in the text. Shift those that would overlap.
export function stackFigures(root: HTMLElement) {
	const figures = [...root.querySelectorAll<HTMLElement>('figure[data-kind="figure"]')];
	function layout() {
		for (const figure of figures) figure.style.removeProperty('--shift');
		const boxes = figures.map((figure) =>
			getComputedStyle(figure).position === 'absolute' ? figure.getBoundingClientRect() : undefined
		);
		let end = -Infinity;
		boxes.forEach((box, i) => {
			if (!box) return;
			const shift = Math.max(0, end - box.top);
			if (shift) figures[i].style.setProperty('--shift', shift + 'px');
			end = box.bottom + shift + 16;
		});
	}
	const observer = new ResizeObserver(layout);
	for (const element of [root, ...figures]) observer.observe(element);
	return () => {
		observer.disconnect();
		for (const figure of figures) figure.style.removeProperty('--shift');
	};
}
