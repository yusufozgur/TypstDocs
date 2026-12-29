<script lang="ts">
	import type { Editor } from '@tiptap/core';
	import type { Node } from '@tiptap/pm/model';
	import { readAddress } from './links.js';
	import SideCard from './SideCard.svelte';

	let {
		editor,
		document,
		position,
		href,
		writable,
		save,
		remove,
		cancel
	}: {
		editor: Editor;
		document: Node;
		position: number;
		// Empty for a new link.
		href: string;
		writable: boolean;
		save: (href: string) => void;
		remove: () => void;
		cancel: () => void;
	} = $props();
	let problem = $state('');

	// Returns whether the address is stored.
	function store(field: HTMLInputElement) {
		problem = '';
		if (!writable || field.value === href) return true;
		if (!field.value.trim()) {
			if (href) remove();
			return true;
		}
		const address = readAddress(field.value);
		if (!address) {
			problem = 'Enter a web address or an email address.';
			return false;
		}
		field.value = address;
		if (address !== href) save(address);
		return true;
	}

	function leave() {
		cancel();
		editor.commands.focus();
	}
</script>

<SideCard label="Link" {editor} {document} {position}>
	<label>
		Address
		<input
			aria-label="Link address"
			aria-invalid={!!problem}
			placeholder="https://"
			inputmode="url"
			autocapitalize="off"
			spellcheck="false"
			readonly={!writable}
			value={href}
			onchange={(event) => store(event.currentTarget)}
			onkeydown={(event) => {
				if (event.key !== 'Enter' && event.key !== 'Escape') return;
				event.preventDefault();
				if (event.key === 'Escape') event.currentTarget.value = href;
				else if (!store(event.currentTarget)) return;
				leave();
			}}
		/>
	</label>
	{#if problem}<p role="status">{problem}</p>{/if}
	{#if href}
		<div class="actions">
			<!-- The address leads out of the app. -->
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a {href} target="_blank" rel="noreferrer">Open</a>
			{#if writable}
				<button
					type="button"
					onclick={() => {
						remove();
						leave();
					}}
				>
					Remove link
				</button>
			{/if}
		</div>
	{/if}
</SideCard>

<style>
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
	input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	p {
		color: var(--danger);
	}
	.actions {
		display: flex;
		gap: 6px;
	}
	.actions > * {
		padding: 4px 8px;
		border: 1px solid var(--line);
		border-radius: 4px;
		text-decoration: none;
	}
	.actions > :hover {
		background: var(--hover);
	}
</style>
