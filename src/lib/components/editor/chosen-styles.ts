import type { Editor } from '@tiptap/core';
import type { Mark } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey } from '@tiptap/pm/state';

export const styles = [
	['bold', 'B'],
	['italic', 'I'],
	['superscript', 'x²'],
	['subscript', 'x₂']
] as const;

// Styles turned on or off at the cursor, and the text typed since then.
type Choice = { from: number; to: number; marks: readonly Mark[] };

const key = new PluginKey<Choice | null>('chosenStyles');

// Keyboards of phones take the word before the cursor and replace it with a longer one. The browser
// then gives the new letters the style of that word, and ProseMirror forgets the chosen one. This
// remembers the choice and applies it to the new letters.
export function keepChosenStyles() {
	return new Plugin<Choice | null>({
		key,
		state: {
			init: () => null,
			apply(tr, choice, old) {
				if (tr.getMeta(key)) return choice;
				const { empty, head, $head, to: end } = tr.selection;
				if (tr.storedMarksSet && tr.storedMarks && empty)
					return { from: head, to: head, marks: tr.storedMarks };
				if (!choice || (!tr.docChanged && !tr.selectionSet)) return choice;
				let { from, to } = choice;
				if (tr.docChanged) {
					if (tr.getMeta('history$') || tr.getMeta('paste') || tr.getMeta('uiEvent')) return null;
					// Outside a composition, the letters after the first one get their style from it, and typing
					// over selected text keeps the style of that text.
					if (tr.getMeta('composition') === undefined && (from < to || !old.selection.empty))
						return null;
					from = tr.mapping.map(from, -1);
					to = tr.mapping.map(to, 1);
				}
				// The keyboard first selects the word that it is about to replace.
				if (!empty && !tr.docChanged && from === to && end === to) return choice;
				if (!empty || head < from || head > to || from < $head.start()) return null;
				return { from, to, marks: choice.marks };
			}
		},
		appendTransaction(transactions, _old, state) {
			const choice = key.getState(state);
			if (!choice || choice.from === choice.to || !transactions.some((tr) => tr.docChanged))
				return null;
			const { from, to, marks } = choice;
			const tr = state.tr;
			for (const [name] of styles) {
				const type = state.schema.marks[name];
				const mark = type.isInSet(marks);
				if (mark) tr.addMark(from, to, mark);
				else tr.removeMark(from, to, type);
			}
			return tr.docChanged ? tr.setMeta(key, true) : null;
		}
	});
}

// The marks that the next letter gets, if they were chosen and nothing was typed yet.
function chosenMarks(state: EditorState) {
	const choice = key.getState(state);
	return choice && choice.from === choice.to && state.selection.empty ? choice.marks : null;
}

export function activeStyles(editor: Editor) {
	const chosen = chosenMarks(editor.state);
	return styles
		.map(([name]) => name)
		.filter((name) =>
			chosen ? chosen.some((mark) => mark.type.name === name) : editor.isActive(name)
		);
}

export function toggleStyle(editor: Editor, name: string) {
	const chosen = chosenMarks(editor.state);
	return editor
		.chain()
		.focus()
		.command(({ tr }) => {
			if (chosen) tr.setStoredMarks(chosen);
			return true;
		})
		.toggleMark(name)
		.run();
}
