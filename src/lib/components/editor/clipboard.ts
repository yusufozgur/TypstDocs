import { referenceable, singletons } from '#lib/document/academic.js';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';

// A copied reference follows its copied target within the same paste.
export function preparePaste(slice: Slice, document: Node) {
	const ids = new Map<string, string>();
	const present = new Set<string>();
	const comments = new Set<unknown>();
	document.descendants((node) => {
		for (const mark of node.marks) if (mark.type.name === 'comment') comments.add(mark.attrs.id);
		if (singletons.includes(node.type.name)) present.add(node.type.name);
	});
	slice.content.descendants((node) => {
		if (referenceable.includes(node.type.name) && typeof node.attrs.id === 'string') {
			ids.set(node.attrs.id, crypto.randomUUID());
		}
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
				nodes.push(
					node.type.create(
						{
							...node.attrs,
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
