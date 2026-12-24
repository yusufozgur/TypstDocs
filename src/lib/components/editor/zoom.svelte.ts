const key = 'typstdocs.zoom';

export const zoomRange = { min: 50, max: 200, step: 10 };

// A personal view setting shared by all panes, in percent. It never affects the manuscript.
class Zoom {
	percent = $state(100);

	load() {
		try {
			const stored = Number(localStorage.getItem(key));
			if (stored >= zoomRange.min && stored <= zoomRange.max) this.percent = stored;
		} catch {
			/* Storage can be disabled. */
		}
	}

	set(percent: number) {
		this.percent = percent;
		try {
			localStorage.setItem(key, String(percent));
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const zoom = new Zoom();
