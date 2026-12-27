import { forFile, forTextField } from '#lib/components/files/line-endings.js';
import { requestJson } from '#lib/request.js';
import { SvelteMap } from 'svelte/reactivity';

class Source {
	text = $state('');
	stored = $state('');
	busy = $state(false);
	issue = $state('');
	justSaved = $state(false);
	revision: string;
	readonly eol: string;

	constructor(snapshot: Snapshot) {
		const { text, eol } = forTextField(snapshot.text);
		this.text = this.stored = text;
		this.eol = eol;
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

	private request<T>(action: string, bib: string, fields = {}) {
		return requestJson<T>(
			'/api/bibliography',
			{ action, path: this.path, bib, ...fields },
			'Cannot access the BibTeX file.'
		);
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
			const result = await this.request<{ revision: string }>('save', bib, {
				text: forFile(text, source.eol),
				revision
			});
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
