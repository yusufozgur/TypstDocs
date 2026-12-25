import { request as send } from '#lib/request.js';

// The citation keys in the BibTeX files of a manuscript.
export class CitationKeys {
	// Undefined while a file cannot be read, since its keys are unknown then.
	known = $state.raw<string[]>();
	private files: string[] = [];

	constructor(
		private readonly path: string,
		private readonly changed: () => void
	) {}

	// Returns a function that cancels the request. The previous keys stay until the next ones are ready.
	load(files: string[]) {
		this.files = files;
		const abort = new AbortController();
		void this.request(abort.signal).then((keys) => {
			if (!abort.signal.aborted) this.known = keys;
		});
		return () => abort.abort();
	}

	// Another program can change the files, so compare them when the author returns to the page.
	async recheck() {
		const { files, known } = this;
		const keys = await this.request();
		if (files === this.files && known === this.known && keys?.join('\n') !== known?.join('\n'))
			this.changed();
	}

	private async request(signal?: AbortSignal) {
		if (!this.files.length) return [];
		const bibs = encodeURIComponent(this.files.join('\n'));
		const query = '?path=' + encodeURIComponent(this.path) + '&bibs=' + bibs;
		try {
			const response = await send('/api/references' + query, { signal });
			return response.ok ? ((await response.json()) as string[]) : undefined;
		} catch {
			return undefined;
		}
	}
}
