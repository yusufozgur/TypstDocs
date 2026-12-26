<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import { findMatches, highlightKey } from './find.js';

	let {
		editor,
		writable,
		document,
		close
	}: {
		editor: Editor;
		writable: boolean;
		document: Node;
		close: () => void;
	} = $props();
	let input: HTMLInputElement;
	let query = $state('');
	let replacement = $state('');
	let message = $state('');
	let index = $state(0);
	const matches = $derived(findMatches(document, query));
	const current = $derived(matches[Math.min(index, matches.length - 1)]);

	onMount(() => {
		input.focus();
		return () => {
			if (!editor.isDestroyed) highlight([]);
		};
	});

	function highlight(found: typeof matches, active?: (typeof matches)[number]) {
		editor.view.dispatch(
			editor.state.tr.setMeta(highlightKey, { matches: found, current: active })
		);
	}

	$effect(() => {
		const found = matches;
		const active = current;
		untrack(() => highlight(found, active));
	});

	function go(to: number) {
		if (!matches.length) return;
		index = (to + matches.length) % matches.length;
		const match = matches[index];
		editor.commands.setTextSelection(match);
		highlight(matches, match);
		// The editor only scrolls to its selection while focused.
		editor.view.dom.querySelector('.current-match')?.scrollIntoView({ block: 'center' });
	}

	function search() {
		message = '';
		const { from } = editor.state.selection;
		go(
			Math.max(
				0,
				matches.findIndex((match) => match.from >= from)
			)
		);
	}

	function replace(all: boolean) {
		if (!writable || !editor.isEditable || !current) return;
		const targets = all ? matches : [current];
		const after = current.from + replacement.length;
		const transaction = editor.state.tr;
		for (const range of targets.toReversed())
			transaction.insertText(replacement, range.from, range.to);
		editor.view.dispatch(transaction);
		message = 'Replaced ' + targets.length;
		if (all) return;
		go(
			Math.max(
				0,
				matches.findIndex((match) => match.from >= after)
			)
		);
	}
</script>

<div class="find" role="search" aria-label="Find and replace">
	<input
		bind:this={input}
		bind:value={query}
		aria-label="Find text"
		placeholder="Find in manuscript"
		oninput={search}
		onkeydown={(event) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				go(index + (event.shiftKey ? -1 : 1));
			}
			if (event.key === 'Escape') close();
		}}
	/>
	<button type="button" onclick={() => go(index - 1)} disabled={!matches.length}>Previous</button>
	<button type="button" onclick={() => go(index + 1)} disabled={!matches.length}>Next</button>
	{#if writable}
		<input bind:value={replacement} aria-label="Replacement text" placeholder="Replace with" />
		<button type="button" onclick={() => replace(false)} disabled={!matches.length}>Replace</button>
		<button type="button" onclick={() => replace(true)} disabled={!matches.length}>
			Replace all
		</button>
	{/if}
	<button type="button" onclick={close}>Close find</button>
	<span aria-live="polite">
		{message ||
			(matches.length
				? Math.min(index, matches.length - 1) + 1 + ' of ' + matches.length
				: query && 'No matches')}
	</span>
</div>

<style>
	.find {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		padding: 6px 8px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-top: 0;
		font-size: 13px;
	}
	input {
		padding: 5px;
		border: 1px solid var(--line);
	}
	button {
		padding: 5px;
	}
	button:disabled {
		opacity: 0.5;
	}
</style>
