import type { Panel } from './typdoc.generated.js';

export const imageFile = /\.(png|jpe?g|webp|gif|svg)$/i;
export const smallestPanel = 10;

export function panelRows(panels: Panel[]) {
	const rows: Panel[][] = [];
	for (const panel of panels) {
		if (!rows.length || panel.breakBefore) rows.push([]);
		rows.at(-1)!.push(panel);
	}
	return rows;
}

function flatten(rows: Panel[][]) {
	return rows.flatMap((row, i) =>
		row.map((panel, j) => ({ ...panel, breakBefore: i > 0 && j === 0 }))
	);
}

// Widths are percentages of the text width. Shrink the other panels of a row that is too wide.
function fit(row: Panel[], fixed?: Panel) {
	const others = row.filter((panel) => panel !== fixed);
	const total = others.reduce((sum, panel) => sum + panel.width, 0);
	const room = 100 - (fixed?.width ?? 0);
	if (total <= room) return row;
	return row.map((panel) =>
		panel === fixed
			? panel
			: { ...panel, width: Math.max(smallestPanel, Math.floor((panel.width * room) / total)) }
	);
}

// Adds to the given row, or to a new row at the end.
export function addPanel(panels: Panel[], src: string, index?: number) {
	const rows = panelRows(panels);
	const row = index === undefined ? undefined : rows[index];
	if (!row) return flatten([...rows, [{ src, width: 100, breakBefore: false }]]);
	const average = Math.round(row.reduce((sum, panel) => sum + panel.width, 0) / row.length);
	return flatten(rows.with(index!, fit([...row, { src, width: average, breakBefore: false }])));
}

export function resizePanel(panels: Panel[], index: number, width: number) {
	const resized = { ...panels[index], width };
	return flatten(
		panelRows(panels.with(index, resized)).map((row) =>
			row.includes(resized) ? fit(row, resized) : row
		)
	);
}

export function toggleRow(panels: Panel[], index: number) {
	const panel = { ...panels[index], breakBefore: !panels[index].breakBefore };
	const rows = panelRows(panels.with(index, panel));
	return flatten(rows.map((row) => (row.includes(panel) ? fit(row) : row)));
}

export function removePanel(panels: Panel[], index: number) {
	return flatten(
		panelRows(panels)
			.map((row) => row.filter((panel) => panel !== panels[index]))
			.filter((row) => row.length)
	);
}
