<script lang="ts">
	import type { Section, Use } from './extensions.js';
	import { formatNumber, headingNumbers } from './heading-numbers.svelte.js';
	import UsedIn from './UsedIn.svelte';

	let {
		sections,
		uses,
		jump,
		insert
	}: {
		sections: Section[];
		uses: Record<string, Use[]>;
		jump: (position: number) => void;
		insert: (id: string) => void;
	} = $props();

	function dragReference(event: DragEvent & { currentTarget: HTMLElement }, id: string) {
		event.dataTransfer?.setData('application/x-typstdocs-ref', id);
		// Dragging the arrow shows its entry under the pointer, as dragging the entry does.
		const entry = event.currentTarget.previousElementSibling;
		if (!entry) return;
		event.dataTransfer?.setDragImage(entry, 12, entry.clientHeight / 2);
	}
</script>

{#each sections as section (section.id || section.position)}
	<div style:padding-left={(section.level - 1) * 10 + 'px'}>
		<UsedIn name={section.title} uses={uses[section.id]} {jump}>
			<button
				type="button"
				class="outline-target py-2 text-left hover:underline"
				draggable={!!section.id}
				ondragstart={(event) => dragReference(event, section.id)}
				onclick={() => jump(section.position)}
			>
				{#if section.detail !== undefined}
					<span class="outline-label">{section.title}</span>
					{section.detail}
				{:else}
					{formatNumber(section.counts ?? [], headingNumbers.style)}
					{section.title}
				{/if}
			</button>
			{#if section.id}
				<button
					type="button"
					class="insert-reference"
					title={'Insert reference to ' + section.title + ' (click or drag)'}
					draggable="true"
					ondragstart={(event) => dragReference(event, section.id)}
					aria-label={'Insert reference to ' + section.title}
					onclick={() => insert(section.id)}
				>
					↗
				</button>
			{/if}
		</UsedIn>
	</div>
{/each}

<style>
	.outline-target {
		flex: 1;
		overflow-wrap: anywhere;
	}
	.outline-label {
		color: var(--muted);
		font-size: 12px;
		font-weight: 600;
	}
	.insert-reference {
		padding: 4px;
		border-radius: 4px;
		color: var(--muted);
	}
	/* The entry looks the same in the drag image as when it is dragged itself. */
	.outline-target:has(+ .insert-reference:active) {
		text-decoration: underline;
	}
	.insert-reference:hover {
		background: var(--hover);
	}
</style>
