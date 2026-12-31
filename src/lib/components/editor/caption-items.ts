import type { Node } from '@tiptap/pm/model';
import type { CaptionText } from '#lib/document/typdoc.generated.js';
import type { Choice } from './reference-menu.svelte.js';

// The attribute that names what each kind of reference points to.
export const referenceTargets: Record<string, string> = {
	citation: 'key',
	crossReference: 'target'
};

// A citation or cross-reference. One in a caption has the position of its figure or table.
export type Reference = {
	node: Node;
	position: number;
	caption?: { text: CaptionText; index: number };
};

// What a caption needs to know about the manuscript to show and change its references.
export type References = {
	// Undefined while the citation keys are unknown.
	keys: readonly string[] | undefined;
	// The short names of the authors by citation key.
	names: Record<string, string>;
	// What cross-references can point to.
	targets: ReadonlySet<unknown>;
	nameOf: (id: string) => string;
	// What the menu after @ offers.
	choices: () => Choice[];
	// What can replace a broken reference of this kind.
	options: (kind: string) => [value: string, label: string][];
	replace: (reference: Node, target: string) => void;
};

export function captionOf(node: Node): CaptionText {
	const caption: unknown = node.attrs.caption;
	return Array.isArray(caption) ? (caption as CaptionText) : [];
}

// Lists all references in the text and in captions.
export function listReferences(doc: Node) {
	const references: Reference[] = [];
	doc.descendants((node, position) => {
		const text = captionOf(node);
		text.forEach((item, index) => {
			if (item.type !== 'text')
				references.push({
					node: doc.type.schema.nodeFromJSON(item),
					position,
					caption: { text, index }
				});
		});
		if (Object.hasOwn(referenceTargets, node.type.name)) references.push({ node, position });
	});
	return references;
}

export function isReferenced(doc: Node, id: unknown) {
	return listReferences(doc).some(
		({ node }) => node.type.name === 'crossReference' && node.attrs.target === id
	);
}

// Points references in a caption elsewhere. The function returns the new target, or undefined to
// keep it. Returns undefined if nothing changes.
export function retargetCaption(
	node: Node,
	change: (kind: string, target: string) => string | undefined
): CaptionText | undefined {
	let changed = false;
	const caption = captionOf(node).map((item) => {
		if (item.type === 'text') return item;
		const name = referenceTargets[item.type];
		const target = change(item.type, String({ ...item.attrs }[name as never]));
		if (target === undefined) return item;
		changed = true;
		return { ...item, attrs: { ...item.attrs, [name]: target } } as typeof item;
	});
	return changed ? caption : undefined;
}
