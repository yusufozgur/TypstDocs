const key = 'typstdocs.pagePosition';

// A personal view setting shared by all panes. It never affects the manuscript.
class PagePosition {
	// From -1 at the left end of the free space, through 0 at the center, to 1 at the right end.
	shift = $state(0);

	load() {
		try {
			const stored = Number(localStorage.getItem(key));
			if (Math.abs(stored) <= 1) this.shift = stored;
		} catch {
			/* Storage can be disabled. */
		}
	}

	set(shift: number) {
		this.shift = Math.max(-1, Math.min(1, shift));
		try {
			localStorage.setItem(key, String(this.shift));
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const pagePosition = new PagePosition();
