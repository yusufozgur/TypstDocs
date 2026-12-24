<script lang="ts">
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import type { PageProps } from './$types';
	let { data }: Pick<PageProps, 'data'> = $props();
</script>

<svelte:head><title>TypstDocs</title></svelte:head>
<AppShell workspace={data.workspace}>
	{#snippet left(tab)}
		{#if tab === 0}
			<div class="folder">
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="#e0efeb"
					stroke="var(--accent)"
					stroke-width="1.6"
					aria-hidden="true"
				>
					<path d="M2 7V5a1 1 0 011-1h6l3 3h9a1 1 0 011 1v11a1 1 0 01-1 1H3a1 1 0 01-1-1ZM2 9h20" />
				</svg>{data.workspace}
			</div>
			{#if data.document}<p>{data.document}</p>{/if}
		{:else}
			<div class="samples"><strong>Heading 1</strong><b>Heading 2</b><span>Paragraph</span></div>
			<p>Element preview</p>
		{/if}
	{/snippet}
	{#snippet right(tab)}
		<p>{tab === 0 ? 'Section headings will appear here.' : 'Cited works will appear here.'}</p>
	{/snippet}
	<section>
		<svg width="184" height="126" viewBox="0 0 184 126" fill="none" aria-hidden="true">
			<ellipse cx="92" cy="109" rx="79" ry="6" fill="#edf3f1" />
			<g stroke="#346a68" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
				<path
					fill="#cae4df"
					d="M20 57Q56 52 92 68Q126 52 164 57L172 104Q133 100 92 111Q55 100 12 104Z"
				/>
				<path
					fill="#fcfdfb"
					d="M26 49Q62 44 92 64Q120 45 158 49L165 98Q122 94 92 108Q59 94 19 98Z"
				/>
				<path
					d="M92 64V108M33 61Q56 59 80 71M32 69Q57 68 80 79M31 77Q57 76 69 83M104 71Q124 60 149 61M104 79Q126 68 150 69M104 87Q123 77 138 77"
					stroke="#88aaa6"
				/>
				<path fill="#31827b" d="M125 58L128 106L134 100L140 105L136 55Z" />
				<path
					d="M90 49Q88 24 114 13Q113 33 91 39M90 45Q86 24 67 25Q70 43 90 45M91 39L105 23M90 45L78 33"
				/>
				<path d="M49 31v10m-5-5h10M135 27v8m-4-4h8" stroke="#b88a47" />
			</g>
		</svg>
		<h2>{data.document ?? 'No manuscript open'}</h2>
		<p>{data.document ? 'Manuscript selected at launch.' : 'This workspace uses .typdoc files.'}</p>
	</section>
</AppShell>

<style>
	section {
		width: min(100%, 740px);
		min-height: 100%;
		background: white;
		border: 1px solid var(--line);
		box-shadow: 0 2px 5px #233b4207;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		text-align: center;
		padding: 24px;
		overflow-wrap: anywhere;
	}
	h2,
	.samples {
		font-family: Georgia, serif;
	}
	h2 {
		font-size: clamp(23px, 2.3vw, 32px);
		margin: 18px 0 6px;
		letter-spacing: -0.65px;
	}
	p {
		color: var(--muted);
		font-size: 13px;
		line-height: 1.65;
		overflow-wrap: anywhere;
	}
	.folder {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 550;
		font-size: 13px;
		overflow-wrap: anywhere;
		margin-bottom: 14px;
	}
	.folder svg {
		flex: none;
	}
	.samples {
		display: grid;
		gap: 12px;
		margin-bottom: 16px;
		font-size: 16px;
	}
	strong {
		font-size: 24px;
	}
	b {
		font-size: 20px;
	}
</style>
