import { expect, test } from 'vitest';
import type { Section } from '../../src/lib/components/editor/extensions.js';
import { limitOutline } from '../../src/lib/components/editor/outline-depth.svelte.js';

test('limits the outline by level, and lists figures only with everything', () => {
	const sections: Section[] = [1, 2, 3, 4].map((level) => ({
		id: String(level),
		kind: 'heading',
		level,
		title: 'Section',
		position: level
	}));
	// A figure before the first heading has level 1.
	sections.unshift({
		id: 'f',
		kind: 'figure',
		level: 1,
		title: 'Figure 1',
		detail: '',
		position: 0
	});
	const positions = (depth: Parameters<typeof limitOutline>[1]) =>
		limitOutline(sections, depth).map(({ position }) => position);
	expect(positions('1')).toEqual([1]);
	expect(positions('2')).toEqual([1, 2]);
	expect(positions('3')).toEqual([1, 2, 3]);
	expect(positions('all')).toEqual([0, 1, 2, 3, 4]);
});
