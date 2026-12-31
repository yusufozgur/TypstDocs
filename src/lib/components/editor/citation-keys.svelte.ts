import { request as send } from '#lib/request.js';
import type { Entry } from '#lib/typst/bibtex.js';

// The works in the BibTeX files of a manuscript.
export class CitationKeys {
	// Undefined while a file cannot be read, since its keys are unknown then.
	works = $state.raw<Entry[]>();
	readonly known = $derived(this.works?.map(({ key }) => key));
	private files: string[] = [];

	constructor(
		private readonly path: string,
		private readonly changed: () => void
	) {}

	// Returns a function that cancels the request. The previous keys stay until the next ones are ready.
	load(files: string[]) {
		this.files = files;
		const abort = new AbortController();
		void this.request(abort.signal).then((works) => {
			if (!abort.signal.aborted) this.works = works;
		});
		return () => abort.abort();
	}

	// Another program can change the files, so compare them when the author returns to the page.
	async recheck() {
		const { files, works } = this;
		const found = await this.request();
		if (
			files === this.files &&
			works === this.works &&
			JSON.stringify(found) !== JSON.stringify(works)
		)
			this.changed();
	}

	private async request(signal?: AbortSignal) {
		if (!this.files.length) return [];
		const bibs = encodeURIComponent(this.files.join('\n'));
		const query = '?path=' + encodeURIComponent(this.path) + '&bibs=' + bibs;
		try {
			const response = await send('/api/references' + query, { signal });
			return response.ok ? ((await response.json()) as Entry[]) : undefined;
		} catch {
			return undefined;
		}
	}
}
