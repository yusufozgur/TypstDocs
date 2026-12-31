import { expect, test } from 'vitest';
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { Slice } from '@tiptap/pm/model';
import { findBroken, replaceTarget } from '../../src/lib/components/editor/broken-references.js';
import { isReferenced } from '../../src/lib/components/editor/caption-items.js';
import { preparePaste } from '../../src/lib/components/editor/clipboard.js';
import { listSections, listUses } from '../../src/lib/components/editor/extensions.js';
import { documentExtensions } from '../../src/lib/document/content.js';

const cite = (key: string) => ({
	type: 'citation',
	attrs: { key, form: 'parenthetical', supplement: '' }
});
const refer = (target: string) => ({ type: 'crossReference', attrs: { target } });
const text = (text: string) => ({ type: 'text', text });
const figure = (id: string, ...caption: object[]) => ({
	type: 'figure',
	attrs: { id, panels: [], caption }
});
const doc = getSchema(documentExtensions).nodeFromJSON({
	type: 'doc',
	content: [
		figure('a', text('After '), cite('old'), text(' and '), cite('kept'), refer('b')),
		{ type: 'paragraph', content: [cite('old')] },
		figure('b', refer('gone'))
	]
});

test('finds references in captions with those in the text', () => {
	const uses = listUses(doc);
	expect(uses.old.map(({ place, before, mark }) => [place, before, mark])).toEqual([
		['0.1', 'After ', '[@old]'],
		['2', '', '[@old]']
	]);
	expect(uses.b).toMatchObject([{ position: 0, before: 'After [@old] and [@kept]' }]);
	expect(isReferenced(doc, 'b')).toBe(true);
	expect(isReferenced(doc, 'a')).toBe(false);
	expect(listSections(doc).map(({ detail }) => detail)).toEqual([
		'After [@old] and [@kept][Figure 2]',
		'[Missing reference]'
	]);
});

test('finds and replaces broken references in captions', () => {
	const broken = findBroken(doc, ['kept', 'new']);
	expect(broken.map(({ node, position }) => [node.type.name, position])).toEqual([
		['citation', 0],
		['citation', 2],
		['crossReference', 4]
	]);
	const state = EditorState.create({ doc });
	const next = replaceTarget(state, broken[0].node, 'new').doc;
	expect(findBroken(next, ['kept', 'new'])).toHaveLength(1);
	expect(next.child(0).attrs.caption).toEqual([
		text('After '),
		cite('new'),
		text(' and '),
		cite('kept'),
		refer('b')
	]);
});

test('points references in copied captions to the copies', () => {
	const { content } = preparePaste(new Slice(doc.content, 0, 0), doc);
	const id = content.child(2).attrs.id as string;
	expect(id).not.toBe('b');
	expect(content.child(0).attrs.caption).toContainEqual(refer(id));
	expect(content.child(2).attrs.caption).toEqual([refer('gone')]);
});
