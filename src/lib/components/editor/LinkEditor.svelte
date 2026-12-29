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
		text,
		writable,
		save,
		rename,
		remove,
		leave
	}: {
		editor: Pick<Editor, 'view'>;
		document: Node;
		position: number;
		// Empty for a new link.
		href: string;
		// Missing if the text cannot be changed here.
		text?: string;
		writable: boolean;
		save: (href: string, text?: string) => void;
		rename: (text: string) => void;
		remove: () => void;
		// Returns to the text.
		leave: () => void;
	} = $props();
	let problem = $state('');
	let address: HTMLInputElement;
	let label = $state<HTMLInputElement>();
	let finished = false;

	// Returns whether the address is stored.
	function store() {
		problem = '';
		if (!writable || finished || address.value === href) return true;
		if (!address.value.trim()) {
			if (href) remove();
			return true;
		}
		const read = readAddress(address.value);
		if (!read) {
			problem = 'Enter a web address or an email address.';
			return false;
		}
		address.value = read;
		if (read === href) return true;
		finished = !href;
		save(read, label?.value);
		return true;
	}

	function storeText() {
		if (!label || !href || !writable || label.value === text) return;
		if (label.value.trim()) rename(label.value);
		else label.value = text ?? '';
	}

	function keydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' && event.key !== 'Escape') return;
		event.preventDefault();
		if (event.key === 'Escape') {
			address.value = href;
			if (label) label.value = text ?? '';
		} else {
			storeText();
			if (!store()) return;
		}
		leave();
	}

	// A new link needs both fields, so it waits until the author leaves the card. Switching to another
	// window, such as to copy the address, is not leaving.
	function focusout({ relatedTarget, currentTarget }: FocusEvent) {
		if (href || !globalThis.document.hasFocus()) return;
		if (relatedTarget instanceof Element && (currentTarget as Element).contains(relatedTarget))
			return;
		store();
	}
</script>

<SideCard label="Link" {editor} {document} {position}>
	<div class="fields" role="presentation" onfocusout={focusout}>
		{#if text !== undefined}
			<label>
				Text
				<input
					bind:this={label}
					aria-label="Link text"
					placeholder={href ? '' : 'Same as the address'}
					readonly={!writable}
					value={text}
					onchange={storeText}
					onkeydown={keydown}
				/>
			</label>
		{/if}
		<label>
			Address
			<input
				bind:this={address}
				aria-label="Link address"
				aria-invalid={!!problem}
				placeholder="https://"
				inputmode="url"
				autocapitalize="off"
				spellcheck="false"
				readonly={!writable}
				value={href}
				onchange={() => {
					if (href) store();
				}}
				onkeydown={keydown}
			/>
		</label>
	</div>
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
	.fields {
		display: grid;
		gap: 8px;
	}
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
