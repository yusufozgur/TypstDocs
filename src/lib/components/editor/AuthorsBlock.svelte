<script lang="ts">
	import type { CaptionText, LinkedText } from '#lib/document/typdoc.generated.js';
	import type { ManuscriptSession } from './session.svelte.js';
	import TextField from './TextField.svelte';

	let {
		session,
		update,
		leave,
		undo
	}: {
		session: ManuscriptSession;
		update: (authors: LinkedText[]) => void;
		leave: () => void;
		undo: (redo: boolean) => void;
	} = $props();
</script>

<span>Authors</span>
<TextField
	label="Authors"
	lines={session.authors}
	multiple
	placeholder="One author per line"
	writable={!!session.token}
	update={(lines: CaptionText[]) => update(lines as LinkedText[])}
	{leave}
	{undo}
/>

<style>
	span {
		display: block;
		margin-bottom: 8px;
		font: 12px system-ui;
		color: var(--muted);
	}
</style>
