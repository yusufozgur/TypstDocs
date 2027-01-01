import { isEmptyHeading, referenceable, singletons } from '#lib/document/academic.js';
import { withoutControls } from '#lib/document/linked-text.js';
import { retargetCaption } from './caption-items.js';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';

// Tables from other programs can have merged cells and a caption element. Fills each merged cell up
// with empty ones, so that the others keep their columns, and keeps the caption as the table's own.
export function readTables(copied: string) {
	const html = withoutControls(copied);
	if (!/<table/i.test(html) || !/\b(col|row)span\b|<caption/i.test(html)) return html;
	const page = new DOMParser().parseFromString(html, 'text/html');
	for (const table of page.querySelectorAll('table')) {
		const text = table.caption?.textContent.replace(/\s+/g, ' ').trim();
		if (text) table.dataset.caption = JSON.stringify([{ type: 'text', text }]);
		table.caption?.remove();
		const rows = [...table.rows];
		rows.forEach((row, index) => {
			for (const cell of [...row.cells]) {
				const { colSpan, rowSpan, cellIndex } = cell;
				const empty = () => page.createElement(cell.tagName);
				for (let column = 1; column < colSpan; column++) cell.after(empty());
				for (const below of rows.slice(index + 1, index + rowSpan))
					for (let column = 0; column < colSpan; column++)
						below.insertBefore(empty(), below.cells[cellIndex] ?? null);
			}
		});
	}
	return page.body.innerHTML;
}

// Gives copied sections, figures, tables and equations new ids. Those that were cut keep theirs, so
// that references to them still work. A copied reference follows its copied target within the same
// paste.
export function preparePaste(slice: Slice, document: Node) {
	const ids = new Map<string, string>();
	const present = new Set<string>();
	const taken = new Set<unknown>();
	const comments = new Set<unknown>();
	document.descendants((node) => {
		for (const mark of node.marks) if (mark.type.name === 'comment') comments.add(mark.attrs.id);
		if (singletons.includes(node.type.name)) present.add(node.type.name);
		if (referenceable.includes(node.type.name) && !isEmptyHeading(node)) taken.add(node.attrs.id);
	});
	slice.content.descendants((node) => {
		const id: unknown = node.attrs.id;
		if (!referenceable.includes(node.type.name) || typeof id !== 'string') return;
		ids.set(id, taken.has(id) || !id.trim() ? crypto.randomUUID() : id);
	});
	function rewrite(content: Fragment): Fragment {
		const nodes: Node[] = [];
		content.forEach((original) => {
			// A comment stays with the original text. Only text that was cut brings its comment along.
			const node = original.mark(
				original.marks.filter(
					({ type, attrs }) => type.name !== 'comment' || !comments.has(attrs.id)
				)
			);
			const name = node.type.name;
			if (singletons.includes(name)) {
				if (present.has(name)) {
					if (name === 'abstract')
						nodes.push(document.type.schema.nodes.paragraph.create(null, rewrite(node.content)));
					return;
				}
				present.add(name);
			}
			if (referenceable.includes(name)) {
				const caption = retargetCaption(node, (kind, target) =>
					kind === 'crossReference' ? ids.get(target) : undefined
				);
				nodes.push(
					node.type.create(
						{
							...node.attrs,
							...(caption && { caption }),
							id: ids.get(String(node.attrs.id)) ?? crypto.randomUUID()
						},
						rewrite(node.content),
						node.marks
					)
				);
			} else if (name === 'crossReference' && ids.has(String(node.attrs.target))) {
				nodes.push(
					node.type.create({ target: ids.get(String(node.attrs.target)) }, null, node.marks)
				);
			} else {
				nodes.push(node.copy(rewrite(node.content)));
			}
		});
		return Fragment.fromArray(nodes);
	}
	const content = rewrite(slice.content);
	const open = Slice.maxOpen(content);
	return new Slice(
		content,
		Math.min(slice.openStart, open.openStart),
		Math.min(slice.openEnd, open.openEnd)
	);
}
