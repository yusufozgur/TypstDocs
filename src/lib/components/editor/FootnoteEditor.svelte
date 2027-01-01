<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import { redo, undo } from '@tiptap/pm/history';
	import type { Node } from '@tiptap/pm/model';
	import type { CaptionText, LinkedText } from '#lib/document/typdoc.generated.js';
	import SideCard from './SideCard.svelte';
	import TextField from './TextField.svelte';

	let {
		editor,
		document,
		position,
		note,
		writable,
		update
	}: {
		editor: Editor;
		document: Node;
		position: number;
		note: LinkedText;
		writable: boolean;
		update: (attrs: { note: LinkedText }) => void;
	} = $props();
</script>

<SideCard label="Footnote" {editor} {document} {position} popup>
	<span>Footnote</span>
	<div class="field">
		<TextField
			label="Footnote text"
			lines={[note]}
			placeholder="Write a footnote"
			{writable}
			update={(lines: CaptionText[]) => update({ note: lines[0] as LinkedText })}
			leave={() => editor.view.focus()}
			undo={(again) => {
				(again ? redo : undo)(editor.state, editor.view.dispatch);
				// This field disappears together with the footnote.
				if (editor.state.doc.nodeAt(position)?.type.name !== 'footnote') editor.view.focus();
			}}
		/>
	</div>
</SideCard>

<style>
	span {
		color: var(--muted);
	}
	.field {
		padding: 4px 2px;
		border: 1px solid var(--line);
		border-radius: 4px;
		font-size: 13px;
	}
</style>
