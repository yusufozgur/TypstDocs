import { isMobile } from '#lib/browser/device.js';
import { browserOnly, request as send } from '#lib/request.js';
import type { TypDoc } from '#lib/document/schema.js';
import { download } from './download.js';

export type Format = 'pdf' | 'typ' | 'html' | 'zip';

export class Publishing {
	preview = $state(false);
	format = $state<Format>(browserOnly && isMobile() ? 'html' : 'pdf');
	artifact = $state.raw<Blob>();
	pdfUrl = $state('');
	text = $state.raw('');
	error = $state('');
	busy = $state(false);
	private generation = 0;
	private request: AbortController | undefined;

	constructor(private readonly path: string) {}

	enter(document: TypDoc) {
		this.preview = true;
		this.show(this.format, document);
	}

	show(format: Format, document: TypDoc) {
		this.format = format;
		this.clear();
		void this.publish(document);
	}

	exit() {
		this.request?.abort();
		this.generation++;
		this.busy = false;
		this.preview = false;
		this.clear();
	}

	private clear() {
		URL.revokeObjectURL(this.pdfUrl);
		this.artifact = undefined;
		this.pdfUrl = '';
		this.text = '';
	}

	async publish(document: TypDoc) {
		const format = this.format;
		const id = ++this.generation;
		this.request?.abort();
		const request = (this.request = new AbortController());
		this.busy = true;
		this.error = '';
		try {
			const response = await send(
				'/api/publish?format=' + format + '&path=' + encodeURIComponent(this.path),
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(document),
					signal: request.signal
				}
			);
			if (!response.ok) throw new Error(await response.text());
			let artifact: Blob;
			let text = '';
			if (format === 'zip') {
				// The preview shows the main file of the project.
				const parts = await response.formData();
				artifact = parts.get('project') as File;
				text = await (parts.get('source') as File).text();
			} else {
				artifact = await response.blob();
				if (format !== 'pdf') text = await artifact.text();
			}
			if (id !== this.generation) return;
			this.clear();
			this.artifact = artifact;
			if (format === 'pdf') this.pdfUrl = URL.createObjectURL(artifact);
			else this.text = text;
		} catch (error) {
			if (id === this.generation) this.error = String(error);
		} finally {
			if (id === this.generation) this.busy = false;
		}
	}

	download() {
		const name = this.path.split('/').at(-1)!;
		if (this.artifact) download(name.replace(/typdoc$/, this.format), this.artifact);
	}
}
