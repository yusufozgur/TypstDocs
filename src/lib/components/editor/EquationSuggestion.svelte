<script lang="ts">
	import type { Editor } from '@tiptap/core';

	let {
		editor,
		position,
		block,
		accept
	}: {
		editor: Editor;
		// Where the typed equation ends.
		position: number;
		block: boolean;
		accept: () => void;
	} = $props();
	let popup: HTMLButtonElement;
	let place = $state({ left: 0, top: 0 });

	// Below the cursor, inside the page.
	$effect(() => {
		const frame = popup.offsetParent;
		if (!frame || position > editor.state.doc.content.size) return;
		const observer = new ResizeObserver(() => {
			const page = frame.getBoundingClientRect();
			const cursor = editor.view.coordsAtPos(position);
			const left = Math.min(cursor.left - page.left, page.width - popup.offsetWidth - 8);
			place = { left: Math.max(8, left), top: cursor.bottom - page.top + 4 };
		});
		observer.observe(frame);
		observer.observe(editor.view.dom);
		return () => observer.disconnect();
	});
</script>

<!-- The focus stays in the text, where Tab accepts the suggestion. -->
<button
	type="button"
	tabindex="-1"
	bind:this={popup}
	style:left={place.left + 'px'}
	style:top={place.top + 'px'}
	onmousedown={(event) => event.preventDefault()}
	onclick={accept}
>
	{block ? 'Block equation' : 'Inline equation'}
	<kbd aria-hidden="true">Tab</kbd>
</button>
<span class="sr-only" role="status">
	Press Tab to make this {block ? 'a block' : 'an inline'} equation, or Escape to keep the text.
</span>

<style>
	button {
		position: absolute;
		z-index: 2;
		padding: 4px 8px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-radius: 5px;
		box-shadow: 0 2px 8px #0002;
		font: 12px/1.5 system-ui;
		white-space: nowrap;
	}
	button:hover {
		background: var(--hover);
		color: var(--accent);
	}
	kbd {
		margin-inline-start: 6px;
		color: var(--muted);
		font: inherit;
	}
	@media (pointer: coarse) {
		button {
			min-height: 40px;
			padding-inline: 14px;
		}
	}
</style>
