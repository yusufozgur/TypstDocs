import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export type Match = { from: number; to: number };

export function findMatches(document: Node, query: string) {
	const matches: Match[] = [];
	if (!query) return matches;
	// Case folding inside the expression keeps offsets valid for characters such as İ.
	const pattern = new RegExp(query.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), 'giu');
	document.descendants((node, pos) => {
		if (!node.isTextblock) return;
		let text = '';
		let start = pos + 1;
		function collect() {
			for (const { index, 0: found } of text.matchAll(pattern))
				matches.push({ from: start + index, to: start + index + found.length });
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

export const highlightKey = new PluginKey<DecorationSet>('find');

// The browser hides the editor selection while the search field has focus.
export function highlightMatches() {
	return new Plugin<DecorationSet>({
		key: highlightKey,
		state: {
			init: () => DecorationSet.empty,
			apply(transaction, decorations) {
				const found = transaction.getMeta(highlightKey) as
					{ matches: Match[]; current?: Match } | undefined;
				if (!found) return decorations.map(transaction.mapping, transaction.doc);
				return DecorationSet.create(
					transaction.doc,
					found.matches.map((match) =>
						Decoration.inline(match.from, match.to, {
							class: match === found.current ? 'match current-match' : 'match'
						})
					)
				);
			}
		},
		props: {
			decorations(state) {
				return this.getState(state);
			}
		}
	});
}
