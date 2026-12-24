import { expect, test } from 'vitest';
import {
	addPanel,
	panelRows,
	removePanel,
	resizePanel,
	toggleRow
} from '../../src/lib/document/panels.js';
import { serializeTypst } from '../../src/lib/typst/serialize.js';
import { createDocument } from '../../src/lib/document/defaults.js';
import type { Panel } from '../../src/lib/document/typdoc.generated.js';

const shape = (panels: Panel[]) =>
	panelRows(panels).map((row) => row.map((panel) => panel.src + panel.width));

test('adds images to rows and keeps each row within the text width', () => {
	let panels = addPanel([], 'a');
	panels = addPanel(panels, 'b', 0);
	expect(shape(panels)).toEqual([['a50', 'b50']]);
	panels = addPanel(panels, 'c');
	panels = addPanel(panels, 'd', 0);
	expect(shape(panels)).toEqual([['a33', 'b33', 'd33'], ['c100']]);
});

test('resizing a panel shrinks its neighbors only when the row is full', () => {
	const panels = addPanel(addPanel(addPanel([], 'a'), 'b', 0), 'c');
	expect(shape(resizePanel(panels, 0, 30))).toEqual([['a30', 'b50'], ['c100']]);
	expect(shape(resizePanel(panels, 0, 80))).toEqual([['a80', 'b20'], ['c100']]);
});

test('splits, joins and removes panels without disturbing other rows', () => {
	const panels = addPanel(addPanel(addPanel([], 'a'), 'b'), 'c', 1);
	expect(shape(panels)).toEqual([['a100'], ['b50', 'c50']]);
	expect(shape(toggleRow(panels, 2))).toEqual([['a100'], ['b50'], ['c50']]);
	expect(shape(toggleRow(panels, 1))).toEqual([['a50', 'b25', 'c25']]);
	expect(shape(removePanel(panels, 1))).toEqual([['a100'], ['c50']]);
	expect(shape(removePanel(panels, 0))).toEqual([['b50', 'c50']]);
});

test('exports a narrow row at its own width', () => {
	const doc = createDocument();
	const row = [30, 20].map((width) => ({ src: 'a.png', width, breakBefore: false }));
	doc.content.content = [{ type: 'figure', attrs: { id: 'f', caption: '', panels: row } }];
	expect(serializeTypst(doc)).toContain('#block(width: 50%, grid(columns: (30fr, 20fr,)');
	row[0].width = 80;
	expect(serializeTypst(doc)).toContain('#grid(columns: (80fr, 20fr,)');
});
