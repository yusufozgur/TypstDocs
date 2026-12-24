<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import ToolbarControl from './ToolbarControl.svelte';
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

	type SelectEvent = Event & { currentTarget: HTMLSelectElement };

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

	const blockStyles = [
		{ value: '0', label: 'Paragraph' },
		...[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: 'Heading ' + n }))
	];
	const tableOptions = [
		{ value: '', label: 'Table actions' },
		...Object.keys(tableActions).map((label) => ({ value: label, label }))
	];
	const templates = [
		{ value: 'default', label: 'Default' },
		{ value: 'preprint', label: 'Preprint' }
	];
	const markNames = {
		bold: 'Bold',
		italic: 'Italic',
		superscript: 'Superscript',
		subscript: 'Subscript'
	};
	const headingSymbols = ['¶', 'H₁', 'H₂', 'H₃', 'H₄', 'H₅', 'H₆'];
</script>

<div class="tools">
	{#if publishing.preview}
		<ToolbarControl label="Back to editor" icon="back" emphasized onclick={togglePreview} />
	{/if}
	{#if editor && !publishing.preview}
		<fieldset disabled={!session.token}>
			<div class="group">
				<ToolbarControl
					label="Block style"
					symbol={headingSymbols[Number(format)] ?? '¶'}
					options={blockStyles}
					value={format}
					onchange={(event: SelectEvent) => {
						const level = Number(event.currentTarget.value);
						if (level)
							editor
								?.chain()
								.focus()
								.setHeading({ level: level as Level })
								.run();
						else editor?.chain().focus().setParagraph().run();
					}}
				/>
				{#each styles as [mark, symbol] (mark)}
					<ToolbarControl
						label={markNames[mark]}
						{symbol}
						pressed={marks.includes(mark)}
						onclick={() => editor?.chain().focus().toggleMark(mark).run()}
					/>
				{/each}
			</div>
			<div class="group">
				<ToolbarControl
					label="Bulleted list"
					icon="bulletList"
					onclick={() => {
						editor?.commands.focus();
						if (editor) toggleList(editor, 'bulletList');
					}}
				/>
				<ToolbarControl
					label="Numbered list"
					icon="orderedList"
					onclick={() => {
						editor?.commands.focus();
						if (editor) toggleList(editor, 'orderedList');
					}}
				/>
				<ToolbarControl
					label="Block quote"
					icon="quote"
					onclick={() => editor?.chain().focus().toggleWrap('blockquote').run()}
				/>
				<ToolbarControl
					label="Code block"
					icon="code"
					onclick={() => {
						if (editor) toggleCodeBlock(editor);
					}}
				/>
				<ToolbarControl
					label="Insert table"
					icon="table"
					onclick={() => {
						if (editor) {
							editor.commands.focus();
							insertTable(editor);
						}
					}}
				/>
				{#if inTable}
					<ToolbarControl
						label="Table actions"
						icon="tableActions"
						options={tableOptions}
						value=""
						onchange={(event: SelectEvent) => {
							const command = tableActions[event.currentTarget.value as keyof typeof tableActions];
							event.currentTarget.value = '';
							if (editor && command) {
								editor.commands.focus();
								run(editor, command);
							}
						}}
					/>
				{/if}
				<ToolbarControl label="Inline math" symbol="Σ" onclick={insertMath} />
			</div>
			<div class="group">
				<ToolbarControl
					label="Undo"
					icon="undo"
					onclick={() => {
						if (editor) undo(editor.state, editor.view.dispatch);
					}}
				/>
				<ToolbarControl
					label="Redo"
					icon="redo"
					onclick={() => {
						if (editor) redo(editor.state, editor.view.dispatch);
					}}
				/>
			</div>
		</fieldset>
		<div class="group">
			<ToolbarControl
				label="Document settings"
				icon="settings"
				expanded={settingsOpen}
				onclick={toggleSettings}
			/>
			<ToolbarControl label="Find" icon="find" onclick={toggleFind} />
		</div>
	{/if}
	<span class="status" role="status">{session.status}</span>
	{#if editor}
		{#if publishing.preview}
			<ToolbarControl
				label="Template"
				icon="template"
				options={templates}
				disabled={!session.token}
				value={session.template}
				onchange={(event: SelectEvent) => {
					session.template = event.currentTarget.value;
					session.changed();
					void publishing.publish('pdf', session.contents());
				}}
			/>
			<ToolbarControl
				label="Download PDF"
				icon="pdf"
				disabled={!publishing.pdfUrl || publishing.busy || !!publishing.error}
				onclick={() => publishing.downloadPdf()}
			/>
			<ToolbarControl
				label="Typst"
				icon="typst"
				disabled={publishing.busy}
				onclick={() => void publishing.publish('typ', session.contents())}
			/>
			<ToolbarControl
				label="HTML"
				icon="html"
				disabled={publishing.busy}
				onclick={() => void publishing.publish('html', session.contents())}
			/>
		{:else}
			<ToolbarControl label="Preview" icon="preview" onclick={togglePreview} />
		{/if}
	{/if}
	{#if session.token}
		<ToolbarControl label="Save" icon="save" onclick={() => void session.save()} />
	{:else if editor && !session.dirty}
		<ToolbarControl
			label="Take control"
			icon="takeControl"
			onclick={() => void session.open(true)}
		/>
	{/if}
</div>

<style>
	.tools,
	fieldset,
	.group {
		display: flex;
		align-items: center;
		gap: 2px;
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
	fieldset {
		min-width: 0;
	}
	.group + .group,
	fieldset + .group {
		border-left: 1px solid var(--line);
		padding-left: 3px;
	}
	.status {
		color: var(--muted);
		font-size: 12px;
		margin-left: auto;
	}
</style>
