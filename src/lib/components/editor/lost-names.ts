import { Plugin } from '@tiptap/pm/state';
import type { Node } from '@tiptap/pm/model';
import { findBroken } from './broken-references.js';

const key = 'typstdocs.lostNames';
const limit = 200;
// Deleting a heading letter by letter must not leave only its first letter.
const pause = 1500;

let names: Map<string, string> | undefined;

function load() {
	if (names) return names;
	names = new Map();
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
		if (Array.isArray(saved))
			for (const [id, name] of saved as unknown[][])
				if (typeof id === 'string' && typeof name === 'string') names.set(id, name);
	} catch {
		/* Storage can be disabled. */
	}
	return names;
}

function remember(id: string, name: string) {
	const known = load();
	if (known.get(id) === name) return;
	known.delete(id);
	known.set(id, name);
	names = new Map([...known].slice(-limit));
	try {
		localStorage.setItem(key, JSON.stringify([...names]));
	} catch {
		/* Keep the names in memory. */
	}
}

// What a broken cross-reference pointed to, if this browser saw it disappear. The manuscript stores
// only the id.
export function lostName(id: unknown) {
	return load().get(String(id));
}

// Remembers the names of referenced elements that disappear. The function lists the names in a
// document by id.
export function rememberLostNames(list: (doc: Node) => Map<string, string>) {
	let before = new Map<string, string>();
	let changed = 0;
	return new Plugin({
		state: {
			init: () => null,
			apply(transaction) {
				if (!transaction.docChanged) return null;
				const now = Date.now();
				if (now - changed > pause) before = list(transaction.before);
				changed = now;
				for (const { node } of findBroken(transaction.doc, undefined)) {
					const id = String(node.attrs.target);
					const name = before.get(id);
					if (name) remember(id, name);
				}
				return null;
			}
		}
	});
}
