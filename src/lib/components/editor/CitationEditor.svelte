<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import type { Citation } from '#lib/document/linked-text.js';
	import Choice from './Choice.svelte';
	import SideCard from './SideCard.svelte';

	let {
		editor,
		document,
		position,
		citation,
		writable,
		update,
		children
	}: {
		editor: Pick<Editor, 'view'>;
		document: Node;
		position: number;
		citation: Citation;
		writable: boolean;
		update: (attrs: Partial<Citation>) => void;
		children?: Snippet;
	} = $props();
</script>

<SideCard label="Citation" {editor} {document} {position}>
	{@render children?.()}
	<Choice
		label="Citation form"
		options={[
			['parenthetical', 'Parenthetical'],
			['prose', 'Prose']
		]}
		value={citation.form}
		disabled={!writable}
		choose={(form) => update({ form: form === 'prose' ? 'prose' : 'parenthetical' })}
	/>
	<p>
		{citation.form === 'prose'
			? 'Names the authors in the sentence, as in “Smith [1] showed”.'
			: 'Adds only the citation, as in “was shown [1]”.'}
	</p>
	<label>
		Page or section
		<input
			placeholder="p. 12"
			readonly={!writable}
			value={citation.supplement}
			autocapitalize="off"
			oninput={(event) => update({ supplement: event.currentTarget.value })}
			onkeydown={(event) => {
				if (event.key !== 'Enter' && event.key !== 'Escape') return;
				event.preventDefault();
				editor.view.focus();
			}}
		/>
	</label>
</SideCard>

<style>
	p,
	label {
		color: var(--muted);
	}
	input {
		width: 100%;
		margin-top: 4px;
		padding: 6px;
		color: var(--ink);
		border: 1px solid var(--line);
		border-radius: 4px;
	}
</style>
