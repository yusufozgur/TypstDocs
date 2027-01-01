import type { Section } from './extensions.js';
import { isSection } from './page-outline.svelte.js';

const key = 'typstdocs.outlineDepth';

export const outlineDepths = {
	1: 'First-level headings',
	2: 'Headings up to level 2',
	3: 'Headings up to level 3',
	all: 'All headings, figures, tables and equations'
};
export type OutlineDepth = `${keyof typeof outlineDepths}`;

// Leaves out what is deeper than the author wants to see.
export function limitOutline(sections: Section[], depth: OutlineDepth) {
	if (depth === 'all') return sections;
	return sections.filter((section) => isSection(section) && section.level <= Number(depth));
}

// A personal view setting shared by all panes. It never affects the table of contents.
class OutlineDepthView {
	depth = $state<OutlineDepth>('all');

	load() {
		try {
			const stored = localStorage.getItem(key) ?? '';
			if (Object.hasOwn(outlineDepths, stored)) this.depth = stored as OutlineDepth;
		} catch {
			/* Storage can be disabled. */
		}
	}

	set(depth: OutlineDepth) {
		this.depth = depth;
		try {
			localStorage.setItem(key, depth);
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const outlineDepth = new OutlineDepthView();
