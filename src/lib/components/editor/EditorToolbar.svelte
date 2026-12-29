<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import Icon from './Icon.svelte';
	import ToolbarControl from './ToolbarControl.svelte';
	import type { Level } from '@tiptap/extension-heading';
	import { zoom, zoomRange } from './zoom.svelte.js';
	import { undo, redo } from '@tiptap/pm/history';
	import { styles, toggleStyle } from './chosen-styles.js';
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
		linked,
		insertMath,
		insertFootnote,
		insertLink,
		toggleFind,
		togglePreview
	}: {
		editor: Editor | undefined;
		session: ManuscriptSession;
		publishing: Publishing;
		format: string;
		marks: string[];
		inTable: boolean;
		linked: boolean;
		insertMath: () => void;
		insertFootnote: () => void;
		insertLink: () => void;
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
	// Whether tools are hidden beyond each edge of the row.
	let hidden = $state({ left: false, right: false });
	let row = $state.raw<HTMLElement>();
	function watch(tools: HTMLElement) {
		row = tools;
		const update = () => {
			const rest = tools.scrollWidth - tools.clientWidth - tools.scrollLeft;
			hidden = { left: tools.scrollLeft > 1, right: rest > 1 };
		};
		// The tools change their width too, such as when the zoom slider opens.
		const sizes = new ResizeObserver(update);
		for (const element of [tools, ...tools.children]) sizes.observe(element);
		tools.addEventListener('scroll', update);
		return () => {
			sizes.disconnect();
			tools.removeEventListener('scroll', update);
		};
	}
	function wheel(event: WheelEvent & { currentTarget: HTMLElement }) {
		const tools = event.currentTarget;
		if (!event.deltaY || tools.scrollWidth <= tools.clientWidth) return;
		event.preventDefault();
		tools.scrollLeft += event.deltaY;
	}
	const headingSymbols = ['¶', 'H₁', 'H₂', 'H₃', 'H₄', 'H₅', 'H₆'];
</script>

{#snippet more(side: 'left' | 'right')}
	<!-- The keyboard reaches the tools without it. -->
	<button
		type="button"
		class={['more', side]}
		aria-hidden="true"
		tabindex="-1"
		onpointerdown={(event) => event.preventDefault()}
		onclick={() =>
			row?.scrollBy({ left: (side === 'left' ? -0.7 : 0.7) * row.clientWidth, behavior: 'smooth' })}
	>
		<Icon name="chevron" size={16} />
	</button>
{/snippet}
<div class="tools" role="toolbar" aria-label="Editing tools">
	{#if editor && !publishing.preview}
		<div class="row">
			<div class="editing" {@attach watch} onwheel={wheel}>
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
								onclick={() => editor && toggleStyle(editor, mark)}
							/>
						{/each}
						<ToolbarControl
							label="Link"
							shortcut="Mod+K"
							icon="link"
							pressed={linked}
							onclick={insertLink}
						/>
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
						<ToolbarControl label="Inline math" shortcut="$x$" symbol="Σ" onclick={insertMath} />
						<ToolbarControl label="Insert footnote" icon="footnote" onclick={insertFootnote} />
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
			{#if hidden.left}{@render more('left')}{/if}
			{#if hidden.right}{@render more('right')}{/if}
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
	.row {
		position: relative;
		display: flex;
		min-width: 0;
	}
	/* The editing tools share one row that scrolls sideways. */
	.editing {
		display: flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
		/* Keeps a focused tool clear of the faded edges. */
		scroll-padding-inline: 44px;
	}
	.editing > * {
		flex: none;
	}
	/* A mask would fade the tools too, but it would also hide their tooltips. */
	.more {
		position: absolute;
		inset-block: 0;
		display: flex;
		align-items: center;
		width: 56px;
		color: var(--accent);
	}
	.more.right {
		right: 0;
		justify-content: flex-end;
		background: linear-gradient(to left, var(--panel) 40%, transparent);
	}
	.more.left {
		left: 0;
		justify-content: flex-start;
		background: linear-gradient(to right, var(--panel) 40%, transparent);
	}
	/* The icon points down. */
	.more.right :global(svg) {
		rotate: -90deg;
	}
	.more.left :global(svg) {
		rotate: 90deg;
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
	@media (pointer: coarse) {
		.take-control {
			min-height: 40px;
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
