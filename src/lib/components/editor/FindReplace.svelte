<script lang="ts">
	import { onMount } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import { findMatches } from './find.js';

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
	const matches = $derived(findMatches(document, query));

	onMount(() => input.focus());

	function next() {
		const { from, to } = editor.state.selection;
		return (
			matches.find((match) => match.from >= to && (from === to || match.from !== from)) ??
			matches[0]
		);
	}

	function navigate(backward = false) {
		const match = backward
			? (matches.findLast(({ to }) => to <= editor.state.selection.from) ?? matches.at(-1))
			: next();
		if (match) editor.chain().setTextSelection(match).scrollIntoView().run();
	}

	function replace(all: boolean) {
		if (!writable || !editor.isEditable) return;
		const { from, to } = editor.state.selection;
		const match = matches.find((range) => range.from === from && range.to === to) ?? next();
		const targets = all ? matches : match ? [match] : [];
		if (!targets.length) return;
		const transaction = editor.state.tr;
		for (const range of targets.toReversed())
			transaction.insertText(replacement, range.from, range.to);
		editor.view.dispatch(transaction.scrollIntoView());
		message = 'Replaced ' + targets.length;
	}
</script>

<div class="find" role="search" aria-label="Find and replace">
	<input
		bind:this={input}
		bind:value={query}
		aria-label="Find text"
		placeholder="Find in manuscript"
		oninput={() => (message = '')}
		onkeydown={(event) => {
			if (event.key === 'Enter') {
				event.preventDefault();
				navigate(event.shiftKey);
			}
			if (event.key === 'Escape') close();
		}}
	/>
	<button type="button" onclick={() => navigate(true)} disabled={!matches.length}>Previous</button>
	<button type="button" onclick={() => navigate()} disabled={!matches.length}>Next</button>
	{#if writable}
		<input bind:value={replacement} aria-label="Replacement text" placeholder="Replace with" />
		<button type="button" onclick={() => replace(false)} disabled={!matches.length}>Replace</button>
		<button type="button" onclick={() => replace(true)} disabled={!matches.length}>
			Replace all
		</button>
	{/if}
	<button type="button" onclick={close}>Close find</button>
	<span aria-live="polite">{message || (query ? matches.length + ' matches' : '')}</span>
</div>

<style>
	.find {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		padding: 8px;
		margin-bottom: 12px;
		background: white;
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
