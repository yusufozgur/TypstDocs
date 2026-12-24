import type { TypDoc } from '#lib/document/schema.js';
import { requestDocument, type Snapshot } from './api.js';
import { changeDraft, drafts, type Draft } from './drafts.js';
import { download } from './download.js';

interface EditorContent {
	read: () => TypDoc['content'];
	load: (content: TypDoc['content'], editable: boolean) => void;
	restore: (content: TypDoc['content']) => void;
	makeReadOnly: () => void;
}

export class ManuscriptSession {
	token = $state('');
	title = $state('');
	authors = $state('');
	bibs = $state('');
	template = $state('');
	status = $state('Opening…');
	problem = $state('');
	dirty = $state(false);
	available = $state.raw<Draft[]>([]);
	storageError = $state(false);

	private snapshot = $state.raw<Snapshot>();
	private loading = false;
	private disposed = false;
	private version = 0;
	private draftId = '';
	private saving: Promise<void> | undefined;
	private debounce: ReturnType<typeof setTimeout> | undefined;
	private periodic: ReturnType<typeof setTimeout> | undefined;
	private draftTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly path: string,
		private readonly draftKey: string,
		private readonly content: EditorContent
	) {}

	start() {
		this.draftId = crypto.randomUUID();
		void this.open();
		void drafts(this.draftKey)
			.then((items) => (this.available = items))
			.catch(() => this.storageFailed());
		const timer = setInterval(() => void this.heartbeat(), 10000);
		return () => {
			this.disposed = true;
			clearInterval(timer);
			this.stopTimers();
			void this.release();
		};
	}

	async open(takeover = false) {
		if (this.loading || this.dirty) return;
		this.loading = true;
		try {
			const result = await requestDocument(takeover ? 'takeover' : 'edit', this.path);
			if (this.disposed) {
				if (result.token) await requestDocument('close', this.path, { token: result.token });
				return;
			}
			if (takeover && !result.token) {
				this.problem = 'Another server is editing this manuscript.';
				return;
			}
			this.snapshot = result;
			this.token = result.token ?? '';
			this.title = result.document.metadata.title;
			this.authors = result.document.metadata.authors.join('\n');
			this.bibs = result.document.bibliographies.join('\n');
			this.template = result.document.publication.template;
			this.content.load(result.document.content, !!this.token);
			this.status = this.token ? 'Saved' : 'Read-only';
			this.problem = '';
		} catch (error) {
			this.problem = String(error);
			this.status = 'Unavailable';
		} finally {
			this.loading = false;
		}
	}

	contents(): TypDoc {
		const document = this.snapshot!.document;
		return {
			...document,
			metadata: {
				...document.metadata,
				title: this.title,
				authors: this.authors.split('\n').filter(Boolean)
			},
			bibliographies: this.bibs.split('\n').filter(Boolean),
			publication: { ...document.publication, template: this.template },
			content: this.content.read()
		};
	}

	changed() {
		this.version++;
		this.dirty = true;
		this.status = 'Unsaved';
		clearTimeout(this.debounce);
		clearTimeout(this.draftTimer);
		this.draftTimer = setTimeout(() => this.backup(), 100);
		this.debounce = setTimeout(() => void this.save(), 600);
		this.periodic ??= setTimeout(() => void this.save(), 3000);
	}

	canRestore(draft: Draft) {
		return !!this.token && !this.dirty && this.snapshot?.revision === draft.revision;
	}

	async restore(draft: Draft) {
		if (!this.canRestore(draft)) return;
		let document: TypDoc;
		try {
			const { parseDocument } = await import('#lib/document/schema.js');
			document = parseDocument(JSON.stringify(draft.document));
		} catch (error) {
			this.problem = String(error);
			return;
		}
		if (!this.canRestore(draft)) return;
		this.title = document.metadata.title;
		this.authors = document.metadata.authors.join('\n');
		this.bibs = document.bibliographies.join('\n');
		this.template = document.publication.template;
		this.content.restore(document.content);
		this.changed();
		this.available = this.available.filter((item) => item.id !== draft.id);
		this.draftId = draft.id;
	}

	downloadCopy(document: TypDoc) {
		download(
			'recovered-' + this.path.split('/').at(-1),
			new Blob([JSON.stringify(document, null, 2) + '\n'], { type: 'application/json' })
		);
	}

	async save() {
		this.stopTimers();
		this.backup();
		this.saving ??= this.write().finally(() => {
			this.saving = undefined;
		});
		await this.saving;
	}

	pageHide() {
		this.backup();
		void this.release();
	}

	async close(allowDiscard = true) {
		if (this.loading) return false;
		await this.save();
		if (
			this.dirty &&
			(!allowDiscard ||
				!confirm('Close without saving to disk? Download a copy first to keep your edits.'))
		)
			return false;
		this.disposed = true;
		await this.release();
		return true;
	}

	private storageFailed() {
		this.storageError = true;
	}

	private backup() {
		if (!this.dirty || !this.snapshot) return;
		void changeDraft(this.draftId, {
			id: this.draftId,
			file: this.draftKey,
			document: this.contents(),
			revision: this.snapshot.revision,
			time: Date.now()
		}).catch(() => this.storageFailed());
	}

	private stopTimers() {
		clearTimeout(this.debounce);
		clearTimeout(this.periodic);
		clearTimeout(this.draftTimer);
		this.periodic = undefined;
	}

	private async write() {
		while (this.dirty && this.token) {
			const submitted = this.version;
			this.status = 'Saving…';
			try {
				const result = await requestDocument<{ revision: string }>('save', this.path, {
					token: this.token,
					revision: this.snapshot!.revision,
					document: this.contents()
				});
				this.snapshot = { ...this.snapshot!, revision: result.revision };
				this.dirty = this.version !== submitted;
				if (!this.dirty) void changeDraft(this.draftId).catch(() => this.storageFailed());
				this.status = 'Saved';
				this.problem = '';
			} catch (error) {
				this.problem = String(error);
				this.status = 'Save failed';
				if (this.problem.includes('permission expired')) this.loseLock();
				break;
			}
		}
	}

	private loseLock() {
		this.token = '';
		this.content.makeReadOnly();
		this.status = 'Read-only';
	}

	private async release() {
		const token = this.token;
		if (!token) return;
		this.loseLock();
		await requestDocument('close', this.path, { token }).catch(() => {});
	}

	private async heartbeat() {
		const token = this.token;
		if (!token) return;
		try {
			await requestDocument('renew', this.path, { token });
		} catch (error) {
			if (token === this.token && String(error).includes('expired')) this.loseLock();
		}
	}
}
