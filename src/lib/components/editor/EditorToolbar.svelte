<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Level } from '@tiptap/extension-heading';
	import { undo, redo } from '@tiptap/pm/history';
	import { styles } from './extensions.js';
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Publishing } from './publishing.svelte.js';

	let {
		editor,
		session,
		publishing,
		format,
		marks,
		togglePreview,
		toggleDetails
	}: {
		editor: Editor | undefined;
		session: ManuscriptSession;
		publishing: Publishing;
		format: string;
		marks: string[];
		togglePreview: () => void;
		toggleDetails: () => void;
	} = $props();
</script>

<div class="tools">
	{#if editor && !publishing.preview}
		<fieldset disabled={!session.token}>
			<select
				aria-label="Block style"
				value={format}
				onchange={(event) => {
					const level = Number(event.currentTarget.value);
					if (level)
						editor
							?.chain()
							.focus()
							.setHeading({ level: level as Level })
							.run();
					else editor?.chain().focus().setParagraph().run();
				}}
			>
				<option value="0">Paragraph</option>
				{#each [1, 2, 3, 4, 5, 6] as n (n)}<option value={String(n)}>Heading {n}</option>{/each}
			</select>
			{#each styles as [mark, label] (mark)}
				<button
					type="button"
					aria-label={mark}
					title={mark}
					aria-pressed={marks.includes(mark)}
					onclick={() => editor?.chain().focus().toggleMark(mark).run()}
				>
					{label}
				</button>
			{/each}
			<button
				type="button"
				title="Undo"
				aria-label="Undo"
				onclick={() => {
					if (editor) undo(editor.state, editor.view.dispatch);
				}}
			>
				↶
			</button>
			<button
				type="button"
				title="Redo"
				aria-label="Redo"
				onclick={() => {
					if (editor) redo(editor.state, editor.view.dispatch);
				}}
			>
				↷
			</button>
		</fieldset>
	{/if}
	{#if editor && !publishing.preview}<button type="button" onclick={toggleDetails}>
			Details
		</button>{/if}
	<span role="status">{session.status}</span>
	{#if editor}
		<button type="button" onclick={togglePreview}>
			{publishing.preview ? 'Write' : 'Preview'}
		</button>
		{#if publishing.preview}
			<select
				aria-label="Template"
				disabled={!session.token}
				value={session.template}
				onchange={(event) => {
					session.template = event.currentTarget.value;
					session.changed();
					void publishing.publish('pdf', session.contents());
				}}
			>
				<option value="default">Default</option><option value="preprint">Preprint</option>
			</select>
			<button
				type="button"
				disabled={!publishing.pdfUrl || publishing.busy || !!publishing.error}
				onclick={() => publishing.downloadPdf()}
			>
				Download PDF
			</button>
			<button
				type="button"
				disabled={publishing.busy}
				onclick={() => void publishing.publish('typ', session.contents())}
			>
				Typst
			</button>
			<button
				type="button"
				disabled={publishing.busy}
				onclick={() => void publishing.publish('html', session.contents())}
			>
				HTML
			</button>
		{/if}
	{/if}
	{#if session.token}<button type="button" onclick={() => void session.save()}>Save</button>
	{:else if editor && !session.dirty}<button type="button" onclick={() => void session.open(true)}>
			Take control
		</button>{/if}
</div>

<style>
	.tools,
	fieldset {
		display: flex;
		align-items: center;
		gap: 3px;
		flex-wrap: wrap;
	}
	.tools {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: 6px 8px;
		background: #f8fbff;
		border: 1px solid var(--line);
		font-size: 13px;
		margin: 0 -18px 18px;
	}
	button,
	select {
		padding: 5px 9px;
		border-radius: 4px;
	}
	button:hover,
	button[aria-pressed='true'] {
		background: #d8edff;
		color: var(--accent);
	}
	button[aria-label='bold'] {
		font-weight: bold;
	}
	button[aria-label='italic'] {
		font-style: italic;
	}
	span {
		color: var(--muted);
		font-size: 12px;
		margin-left: auto;
	}
</style>
