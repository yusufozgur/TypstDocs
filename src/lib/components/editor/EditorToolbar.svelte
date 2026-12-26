<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import Icon from './Icon.svelte';
	import ToolbarControl from './ToolbarControl.svelte';
	import type { Level } from '@tiptap/extension-heading';
	import { zoom, zoomRange } from './zoom.svelte.js';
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
		togglePreview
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
	} = $props();

	// Offer three heading levels, plus the current one in documents that use more.
	const blockStyles = $derived([
		{ value: '0', label: 'Paragraph' },
		...[1, 2, 3, ...(Number(format) > 3 ? [Number(format)] : [])].map((n) => ({
			value: String(n),
			label: 'Heading ' + n
		}))
	]);
	const tableOptions = [
		{ value: '', label: 'Table actions' },
		...Object.keys(tableActions).map((label) => ({ value: label, label }))
	];
	let zooming = $state(false);
	const markNames = {
		bold: 'Bold',
		italic: 'Italic',
		superscript: 'Superscript',
		subscript: 'Subscript'
	};
	const markShortcuts = {
		bold: 'Mod+B',
		italic: 'Mod+I',
		superscript: 'Mod+.',
		subscript: 'Mod+,'
	};
	const headingSymbols = ['¶', 'H₁', 'H₂', 'H₃', 'H₄', 'H₅', 'H₆'];
</script>

<div class="tools" role="toolbar" aria-label="Editing tools">
	{#if editor && !publishing.preview}
		<div class="editing">
			<fieldset disabled={!session.token}>
				<div class="group">
					<ToolbarControl
						label="Block style"
						shortcut="Mod+Alt+0–3"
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
							shortcut={markShortcuts[mark]}
							{symbol}
							pressed={marks.includes(mark)}
							onclick={() => editor?.chain().focus().toggleMark(mark).run()}
						/>
					{/each}
				</div>
				<div class="group">
					<ToolbarControl
						label="Bulleted list"
						shortcut="Mod+Shift+8"
						icon="bulletList"
						onclick={() => {
							editor?.commands.focus();
							if (editor) toggleList(editor, 'bulletList');
						}}
					/>
					<ToolbarControl
						label="Numbered list"
						shortcut="Mod+Shift+7"
						icon="orderedList"
						onclick={() => {
							editor?.commands.focus();
							if (editor) toggleList(editor, 'orderedList');
						}}
					/>
					<ToolbarControl
						label="Block quote"
						shortcut="Mod+Shift+9"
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
								const command =
									tableActions[event.currentTarget.value as keyof typeof tableActions];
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
						shortcut="Mod+Z"
						icon="undo"
						onclick={() => {
							if (editor) undo(editor.state, editor.view.dispatch);
						}}
					/>
					<ToolbarControl
						label="Redo"
						shortcut="Mod+Shift+Z"
						icon="redo"
						onclick={() => {
							if (editor) redo(editor.state, editor.view.dispatch);
						}}
					/>
				</div>
			</fieldset>
			<div class="group">
				<ToolbarControl label="Find" shortcut="Mod+F" icon="find" onclick={toggleFind} />
			</div>
			<div class="group zoom">
				<ToolbarControl
					label="Zoom"
					icon="zoom"
					detail={zoom.percent + '%'}
					expanded={zooming}
					onclick={() => (zooming = !zooming)}
				/>
				{#if zooming}
					<input
						type="range"
						{@attach (slider: HTMLElement) =>
							slider.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
						aria-label="Zoom level"
						title="Double-click for 100%"
						{...zoomRange}
						value={zoom.percent}
						oninput={(event) => zoom.set(event.currentTarget.valueAsNumber)}
						ondblclick={() => zoom.set(100)}
					/>
				{/if}
			</div>
		</div>
	{/if}
	<span class="status" role="status">{session.status}</span>
	{#if editor}
		<ToolbarControl
			label={publishing.preview ? 'Switch to editor' : 'Switch to preview'}
			modes={[
				{ icon: 'edit', current: !publishing.preview },
				{ icon: 'preview', current: publishing.preview }
			]}
			onclick={togglePreview}
		/>
	{/if}
	{#if session.token && !session.conflict && session.status === 'Save failed'}
		<button class="retry" type="button" onclick={() => void session.save()}>Retry save</button>
	{:else if editor && !session.token && !session.dirty}
		<button class="take-control" type="button" onclick={() => void session.open(true)}>
			<Icon name="takeControl" />
			Take control
		</button>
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
		padding: 6px 8px;
		background: var(--panel);
		border: 1px solid var(--line);
		font-size: 13px;
	}
	fieldset {
		min-width: 0;
	}
	.group + .group,
	fieldset + .group {
		border-left: 1px solid var(--line);
		padding-left: 3px;
	}
	.editing {
		display: contents;
	}
	.take-control {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
		min-height: 30px;
		margin-left: 6px;
		padding: 0 12px;
		border-radius: 5px;
		background: var(--accent);
		color: var(--panel);
		font-weight: 600;
	}
	.take-control:hover {
		filter: brightness(1.25);
	}
	/* On touch screens, the editing tools share one row that scrolls sideways. */
	@media (pointer: coarse) {
		.take-control {
			min-height: 40px;
		}
		.tools,
		.editing,
		.editing :is(fieldset, .group) {
			flex-wrap: nowrap;
		}
		.editing {
			display: flex;
			align-items: center;
			gap: 2px;
			min-width: 0;
			overflow-x: auto;
			scrollbar-width: none;
			/* The faded edge shows that there is more. */
			padding-right: 24px;
			mask-image: linear-gradient(to left, transparent, black 24px);
		}
		.editing > * {
			flex: none;
		}
	}
	.zoom input {
		width: 90px;
		margin: 0 6px;
		accent-color: var(--accent);
	}
	.retry {
		padding: 5px 9px;
		border: 1px solid var(--line);
		border-radius: 5px;
		font-weight: 600;
	}
	.retry:hover {
		background: var(--selected);
	}
	.status {
		color: var(--muted);
		font-size: 12px;
		margin-left: auto;
	}
</style>
