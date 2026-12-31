import { expect, test } from 'vitest';
import type { Section } from '../../src/lib/components/editor/extensions.js';
import { nearbySections } from '../../src/lib/components/editor/page-outline.svelte.js';

const sections: Section[] = [1, 2, 3, 1, 2, 2, 1].map((level, position) => ({
	id: String(position),
	kind: 'heading',
	level,
	title: 'Section',
	position
}));
const nearby = (current: number | undefined, room: number, list = sections) =>
	nearbySections(list, current, room).map(({ position }) => position);

test('lists all sections if they fit, without figures', () => {
	const figure = { ...sections[0], kind: 'figure', detail: '', position: 7 };
	expect(nearby(0, 7, [...sections, figure])).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

test('lists only the subsections around the current section if there is little room', () => {
	expect(nearby(2, 6)).toEqual([0, 1, 2, 3, 6]);
	expect(nearby(3, 6)).toEqual([0, 3, 4, 5, 6]);
	expect(nearby(6, 6)).toEqual([0, 3, 6]);
	expect(nearby(undefined, 6)).toEqual([0, 3, 6]);
});
