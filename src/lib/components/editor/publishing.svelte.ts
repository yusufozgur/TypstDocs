import type { TypDoc } from '#lib/document/schema.js';
import { download } from './download.js';

type Format = 'pdf' | 'typ' | 'html';

export class Publishing {
	preview = $state(false);
	pdfUrl = $state('');
	error = $state('');
	busy = $state(false);
	private pdf: Blob | undefined;
	private generation = 0;
	private request: AbortController | undefined;

	constructor(private readonly path: string) {}

	enter(document: TypDoc) {
		this.preview = true;
		this.clearPdf();
		void this.publish('pdf', document);
	}

	exit() {
		this.request?.abort();
		this.generation++;
		this.busy = false;
		this.preview = false;
		this.clearPdf();
	}

	private clearPdf() {
		URL.revokeObjectURL(this.pdfUrl);
		this.pdf = undefined;
		this.pdfUrl = '';
	}

	async publish(format: Format, document: TypDoc) {
		const id = ++this.generation;
		this.request?.abort();
		const request = (this.request = new AbortController());
		this.busy = true;
		this.error = '';
		try {
			const response = await fetch(
				'/api/publish?format=' + format + '&path=' + encodeURIComponent(this.path),
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(document),
					signal: request.signal
				}
			);
			if (!response.ok) throw new Error(await response.text());
			const blob = await response.blob();
			if (id !== this.generation) return;
			if (format === 'pdf') {
				this.clearPdf();
				this.pdf = blob;
				this.pdfUrl = URL.createObjectURL(blob);
			} else {
				download(this.filename(format), blob);
			}
		} catch (error) {
			if (id === this.generation) this.error = String(error);
		} finally {
			if (id === this.generation) this.busy = false;
		}
	}

	downloadPdf() {
		if (this.pdf) download(this.filename('pdf'), this.pdf);
	}

	private filename(format: Format) {
		return this.path
			.split('/')
			.at(-1)!
			.replace(/typdoc$/, format);
	}
}
