import { request as send } from '#lib/request.js';
import { SvelteMap } from 'svelte/reactivity';

class Source {
	text = $state('');
	stored = $state('');
	busy = $state(false);
	issue = $state('');
	justSaved = $state(false);
	revision: string;

	constructor(snapshot: Snapshot) {
		this.text = this.stored = snapshot.text;
		this.revision = snapshot.revision;
	}
	get dirty() {
		return this.text !== this.stored;
	}
}

type Snapshot = { text: string; revision: string };

// Open BibTeX editors, keyed by file. Drafts survive moving or removing a references block.
export class BibSources {
	readonly editors = new SvelteMap<string, Source>();

	constructor(
		private readonly path: string,
		private readonly changed: () => void
	) {}

	get dirty() {
		return [...this.editors.values()].some((source) => source.dirty);
	}

	private async request<T>(action: string, bib: string, fields = {}) {
		const response = await send('/api/bibliography', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ action, path: this.path, bib, ...fields })
		});
		if (!response.ok) throw new Error((await response.text()) || 'Cannot access the BibTeX file.');
		return (await response.json()) as T;
	}

	// Creates a missing file. A new or empty file opens for editing.
	async select(bib: string) {
		const snapshot = await this.request<Snapshot>('select', bib);
		if (!snapshot.text.trim() && !this.editors.has(bib))
			this.editors.set(bib, new Source(snapshot));
	}

	async open(bib: string) {
		const snapshot = await this.request<Snapshot>('open', bib);
		if (!this.editors.has(bib)) this.editors.set(bib, new Source(snapshot));
	}

	async save(bib: string) {
		const source = this.editors.get(bib);
		if (!source?.dirty || source.busy) return;
		const { text, revision } = source;
		source.busy = true;
		source.issue = '';
		source.justSaved = false;
		try {
			const result = await this.request<{ revision: string }>('save', bib, { text, revision });
			source.stored = text;
			source.revision = result.revision;
			source.justSaved = true;
			this.changed();
		} catch (error) {
			source.issue = (error as Error).message;
		} finally {
			source.busy = false;
		}
	}
}
