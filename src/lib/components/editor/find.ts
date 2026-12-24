import type { Node } from '@tiptap/pm/model';

export function findMatches(document: Node, query: string) {
	const matches: { from: number; to: number }[] = [];
	if (!query) return matches;
	document.descendants((node, pos) => {
		if (!node.isTextblock) return;
		let text = '';
		let start = pos + 1;
		function collect() {
			let at = text.indexOf(query);
			while (at !== -1) {
				matches.push({ from: start + at, to: start + at + query.length });
				at = text.indexOf(query, at + query.length);
			}
			text = '';
		}
		node.forEach((child, offset) => {
			if (child.isText) text += child.text;
			else {
				collect();
				start = pos + 1 + offset + child.nodeSize;
			}
		});
		collect();
		return false;
	});
	return matches;
}
