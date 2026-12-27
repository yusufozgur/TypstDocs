<script lang="ts">
	import { deviceFolder } from '#lib/browser/folder.svelte.js';

	let { saveAll }: { saveAll: () => Promise<void> } = $props();
</script>

{#if deviceFolder.locked}
	<section class="welcome">
		<h2>Continue in “{deviceFolder.locked.handle.name}”</h2>
		<p>Your browser asks you to allow access to the folder again.</p>
		<div class="access">
			<button type="button" onclick={() => void deviceFolder.unlock()}>Open the folder</button>
			<button type="button" onclick={() => void deviceFolder.leave(saveAll)}>
				Use browser storage
			</button>
		</div>
	</section>
{:else}
	<section class="welcome">
		<svg width="184" height="126" viewBox="0 0 184 126" fill="none" aria-hidden="true">
			<ellipse cx="92" cy="109" rx="79" ry="6" fill="var(--hover)" />
			<g stroke="#666" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">
				<path
					fill="#e4e4e4"
					d="M20 57Q56 52 92 68Q126 52 164 57L172 104Q133 100 92 111Q55 100 12 104Z"
				/>
				<path fill="#fff" d="M26 49Q62 44 92 64Q120 45 158 49L165 98Q122 94 92 108Q59 94 19 98Z" />
				<path
					d="M92 64V108M33 61Q56 59 80 71M32 69Q57 68 80 79M31 77Q57 76 69 83M104 71Q124 60 149 61M104 79Q126 68 150 69M104 87Q123 77 138 77"
					stroke="#aaa"
				/>
				<path fill="#929292" d="M125 58L128 106L134 100L140 105L136 55Z" />
				<path
					d="M90 49Q88 24 114 13Q113 33 91 39M90 45Q86 24 67 25Q70 43 90 45M91 39L105 23M90 45L78 33"
				/>
				<path d="M49 31v10m-5-5h10M135 27v8m-4-4h8" stroke="#b88a47" />
			</g>
		</svg>
		<h2>No manuscript open</h2>
		<p>In Files, hover over a folder, right-click it and choose New manuscript.</p>
	</section>
{/if}

<style>
	.welcome {
		margin: 24px 0;
		width: min(100%, 740px);
		flex: 1;
		background: var(--panel);
		border: 1px solid var(--line);
		box-shadow: 0 2px 5px #00000007;
		display: flex;
		align-items: center;
		justify-content: center;
		flex-direction: column;
		text-align: center;
		padding: 24px;
		overflow-wrap: anywhere;
	}
	.access {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
		margin-top: 14px;
	}
	.access button {
		padding: 7px 12px;
		border: 1px solid var(--line);
		border-radius: 5px;
	}
	.access button:hover {
		background: var(--hover);
	}
	h2 {
		font-family: var(--serif);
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
</style>
