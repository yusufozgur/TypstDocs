<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Level } from '@tiptap/extension-heading';
	import { undo, redo } from '@tiptap/pm/history';
	import { styles } from './extensions.js';
	import type { ManuscriptSession } from './session.svelte.js';
	import type { Publishing } from './publishing.svelte.js';
	import {
		insertTable,
		run,
		tableActions,
		toggleCodeBlock,
		toggleList
	} from './structure-commands.js';

	let {
		editor,
		session,
		publishing,
		format,
		marks,
		inTable,
		insertMath,
		toggleFind,
		togglePreview,
		toggleSettings,
		settingsOpen
	}: {
		editor: Editor | undefined;
		session: ManuscriptSession;
		publishing: Publishing;
		format: string;
		marks: string[];
		inTable: boolean;
		insertMath: () => void;
		toggleFind: () => void;
		togglePreview: () => void;
		toggleSettings: () => void;
		settingsOpen: boolean;
	} = $props();
</script>

<div class="tools">
	{#if publishing.preview}
		<button class="back" type="button" onclick={togglePreview}>
			<span aria-hidden="true">←</span> Back to editor
		</button>
	{/if}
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
				onclick={() => {
					editor?.commands.focus();
					if (editor) toggleList(editor, 'bulletList');
				}}
			>
				Bulleted list
			</button>
			<button
				type="button"
				onclick={() => {
					editor?.commands.focus();
					if (editor) toggleList(editor, 'orderedList');
				}}
			>
				Numbered list
			</button>
			<button type="button" onclick={() => editor?.chain().focus().toggleWrap('blockquote').run()}>
				Block quote
			</button>
			<button
				type="button"
				onclick={() => {
					if (editor) toggleCodeBlock(editor);
				}}
			>
				Code block
			</button>
			<button
				type="button"
				onclick={() => {
					if (editor) {
						editor.commands.focus();
						insertTable(editor);
					}
				}}
			>
				Insert table
			</button>
			<button type="button" onclick={insertMath}>Inline math</button>
			{#if inTable}
				<select
					aria-label="Table actions"
					value=""
					onchange={(event) => {
						const command = tableActions[event.currentTarget.value as keyof typeof tableActions];
						event.currentTarget.value = '';
						if (editor && command) {
							editor.commands.focus();
							run(editor, command);
						}
					}}
				>
					<option value="">Table actions</option>
					{#each Object.keys(tableActions) as label (label)}<option value={label}>
							{label}
						</option>{/each}
				</select>
			{/if}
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
	{#if editor && !publishing.preview}<button
			type="button"
			aria-label="Document settings"
			title="Document settings"
			aria-expanded={settingsOpen}
			onclick={toggleSettings}
		>
			<svg
				width="17"
				height="17"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				aria-hidden="true"
			>
				<path
					stroke-linejoin="round"
					d="m10 3-.6 2.5-1.6.9-2.5-.7-2 3.5 1.9 1.8v2l-1.9 1.8 2 3.5 2.5-.7 1.6.9.6 2.5h4l.6-2.5 1.6-.9 2.5.7 2-3.5-1.9-1.8v-2l1.9-1.8-2-3.5-2.5.7-1.6-.9L14 3z"
				/>
				<circle cx="12" cy="12" r="3" />
			</svg>
		</button>
		<button type="button" onclick={toggleFind}>Find</button>
	{/if}
	<span class="status" role="status">{session.status}</span>
	{#if editor}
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
		{:else}
			<button type="button" onclick={togglePreview}>Preview</button>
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
		background: var(--panel);
		border: 1px solid var(--line);
		font-size: 13px;
		margin: 0 -18px 18px;
	}
	button,
	select {
		padding: 5px 9px;
		border-radius: 4px;
	}
	.back {
		border: 1px solid var(--line);
		font-weight: 600;
	}
	button:hover,
	button[aria-pressed='true'] {
		background: var(--selected);
		color: var(--accent);
	}
	button[aria-label='bold'] {
		font-weight: bold;
	}
	button[aria-label='italic'] {
		font-style: italic;
	}
	.status {
		color: var(--muted);
		font-size: 12px;
		margin-left: auto;
	}
</style>
