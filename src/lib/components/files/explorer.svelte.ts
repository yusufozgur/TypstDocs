import { request } from '#lib/request.js';
import { SvelteMap } from 'svelte/reactivity';
import type { WorkspaceEntry } from '#lib/server/workspace.js';

type Folder =
	{ state: 'loading' } | { state: 'error' } | { state: 'ready'; entries: WorkspaceEntry[] };

export class Explorer {
	folders = new SvelteMap<string, Folder>();
	selected = $state<string | null>(null);

	async expand(path: string) {
		const pending: Folder = { state: 'loading' };
		this.folders.set(path, pending);
		try {
			const response = await request('/api/files?path=' + encodeURIComponent(path));
			if (!response.ok) throw new Error('Folder unavailable');
			const entries = (await response.json()) as WorkspaceEntry[];
			if (this.folders.get(path) === pending) this.folders.set(path, { state: 'ready', entries });
		} catch {
			if (this.folders.get(path) === pending) this.folders.set(path, { state: 'error' });
		}
	}

	forget(path: string) {
		for (const folder of this.folders.keys()) {
			if (folder === path || folder.startsWith(path + '/')) this.folders.delete(folder);
		}
		if (this.selected === path || this.selected?.startsWith(path + '/')) this.selected = null;
	}

	refresh() {
		const paths = [...this.folders.keys()];
		return Promise.all((paths.length ? paths : ['.']).map((path) => this.expand(path)));
	}
}
