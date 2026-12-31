import type { Section } from './extensions.js';

const key = 'typstdocs.pageOutline';

// A personal view setting shared by all panes. It never affects the manuscript.
class PageOutlineView {
	shown = $state(false);

	load() {
		try {
			this.shown = localStorage.getItem(key) === 'shown';
		} catch {
			/* Storage can be disabled. */
		}
	}

	toggle() {
		this.shown = !this.shown;
		try {
			localStorage.setItem(key, this.shown ? 'shown' : 'hidden');
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const pageOutline = new PageOutlineView();

// Numbered blocks, such as figures, belong to the section around them.
export const isSection = ({ detail }: Section) => detail === undefined;

// Lists all sections if there is room for them. Otherwise, only the section at the current position
// shows its subsections.
export function nearbySections(sections: Section[], current: number | undefined, room: number) {
	const all = sections.filter(isSection);
	if (all.length <= room) return all;
	const top = Math.min(...all.map(({ level }) => level));
	const at = all.findIndex(({ position }) => position === current);
	const start = all.findLastIndex(({ level }, i) => i <= at && level === top);
	const next = all.findIndex(({ level }, i) => i > at && level === top);
	const end = next < 0 ? all.length : next;
	return all.filter(({ level }, i) => level === top || (at >= 0 && i > start && i < end));
}
