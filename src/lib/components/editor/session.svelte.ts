import type { LinkedText } from '#lib/document/typdoc.generated.js';
import type { TypDoc } from '#lib/document/schema.js';
import { fontSizes } from '#lib/document/typography.js';
import { requestDocument, type Snapshot } from './api.js';
import { changeDraft, drafts, type Draft } from './drafts.js';
import { download } from './download.js';
import { leaseExpired, RequestError } from '#lib/request.js';

function isExpired(error: unknown) {
	return error instanceof RequestError && error.status === leaseExpired;
}

interface EditorContent {
	read: () => TypDoc['content'];
	load: (content: TypDoc['content'], editable: boolean) => void;
	restore: (content: TypDoc['content']) => void;
	setEditable: (editable: boolean) => void;
}

export class ManuscriptSession {
	token = $state('');
	// One line for each author. Lines can be empty during editing.
	authors = $state.raw<LinkedText[]>([]);
	template = $state('');
	fontSize = $state(fontSizes.default);
	status = $state('Opening…');
	problem = $state('');
	dirty = $state(false);
	available = $state.raw<Draft[]>([]);
	storageError = $state(false);

	// The version of the file that another program saved while there were unsaved edits here.
	conflict = $state.raw<Snapshot>();
	private keepOther = false;
	private snapshot = $state.raw<Snapshot>();
	private loading = false;
	private disposed = false;
	private version = 0;
	private draftId = '';
	private saves: BroadcastChannel | undefined;
	private saving: Promise<void> | undefined;
	private reacquiring: Promise<boolean> | undefined;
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
		// Read-only panes and windows follow the one that edits.
		const saves = (this.saves = new BroadcastChannel('typstdocs.saved.' + this.draftKey));
		saves.onmessage = () => {
			if (!this.token) void this.recheck();
		};
		return () => {
			this.disposed = true;
			saves.close();
			this.saves = undefined;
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
			this.loadSettings(result.document);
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

	// Another program, such as Syncthing, can change the file while nobody types here.
	async recheck() {
		if (!this.snapshot || this.loading || this.dirty || this.saving) return;
		const { version, token } = this;
		try {
			const result = await requestDocument('load', this.path);
			if (this.disposed || this.version !== version || this.token !== token || this.loading) return;
			if (result.revision === this.snapshot.revision) return;
			this.snapshot = result;
			this.loadSettings(result.document);
			this.content.load(result.document.content, !!token);
		} catch {
			/* Saving reports a file that is missing or damaged. */
		}
	}

	contents(): TypDoc {
		const document = this.snapshot!.document;
		return {
			...document,
			metadata: {
				...document.metadata,
				authors: this.authors.filter((author) => author.length)
			},
			publication: {
				template: this.template,
				options: { ...document.publication.options, fontSize: this.fontSize }
			},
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
		this.loadSettings(document);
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

	pageShow(event: PageTransitionEvent) {
		if (event.persisted && !this.token) void this.regain();
	}

	// Edits again after losing the permission. Unsaved edits stay, and saving them reports a file that
	// changed in the meantime.
	async regain(takeover = false) {
		if (!this.dirty) return this.open(takeover);
		if (this.token || !(await this.reacquire(takeover))) return;
		this.content.setEditable(true);
		await this.save();
	}

	async discard(draft: Draft) {
		if (!confirm('Permanently discard this local draft?')) return;
		try {
			await changeDraft(draft.id);
			this.available = this.available.filter((item) => item.id !== draft.id);
		} catch {
			this.storageFailed();
		}
	}

	async close(allowDiscard = true) {
		if (this.loading) {
			// A file must not move while it opens. Otherwise, opening gives the file back when it is done.
			this.disposed = allowDiscard;
			return allowDiscard;
		}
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

	private async findConflict() {
		const current = await requestDocument('load', this.path).catch(() => undefined);
		this.conflict = current?.revision === this.snapshot?.revision ? undefined : current;
	}

	// Saves this version over the other one, which stays beside it as a separate manuscript.
	async keepMine() {
		await this.saving;
		if (!this.conflict || !this.token) return;
		// This holds until a save succeeds, so that no later attempt drops the other version.
		this.keepOther = true;
		this.snapshot = { ...this.snapshot!, revision: this.conflict.revision };
		await this.save();
	}

	// Loads the other version. The edits made here become a draft that can be restored.
	async useOther() {
		await this.saving;
		const other = await requestDocument('load', this.path).catch(() => undefined);
		if (!this.conflict || !this.token || !other) return;
		try {
			let version: number;
			do {
				version = this.version;
				await changeDraft(this.draftId, {
					id: this.draftId,
					file: this.draftKey,
					document: this.contents(),
					revision: other.revision,
					time: Date.now()
				});
				await this.saving;
			} while (version !== this.version);
		} catch {
			this.storageFailed();
			return;
		}
		if (this.disposed || !this.token) return;
		this.stopTimers();
		this.snapshot = other;
		this.conflict = undefined;
		this.keepOther = false;
		this.dirty = false;
		this.status = 'Saved';
		this.problem = '';
		this.draftId = crypto.randomUUID();
		this.loadSettings(other.document);
		this.content.load(other.document.content, true);
		this.available = await drafts(this.draftKey).catch(() => this.available);
	}

	private loadSettings(document: TypDoc) {
		this.authors = document.metadata.authors;
		this.template = document.publication.template;
		this.fontSize = document.publication.options.fontSize ?? fontSizes.default;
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
					document: this.contents(),
					keepOther: this.keepOther
				});
				this.keepOther = false;
				this.conflict = undefined;
				this.snapshot = { ...this.snapshot!, revision: result.revision };
				this.dirty = this.version !== submitted;
				if (!this.dirty) void changeDraft(this.draftId).catch(() => this.storageFailed());
				this.status = 'Saved';
				this.problem = '';
				this.saves?.postMessage(null);
			} catch (error) {
				const expired = isExpired(error);
				if (expired && (await this.reacquire())) continue;
				this.problem = String(error);
				this.status = 'Save failed';
				if (expired) this.loseLock();
				else await this.findConflict();
				break;
			}
		}
	}

	// Browsers pause timers in hidden tabs, so an idle lease can expire while nobody else edits.
	private reacquire(takeover = false) {
		return (this.reacquiring ??= this.requestLease(takeover).finally(() => {
			this.reacquiring = undefined;
		}));
	}

	private async requestLease(takeover: boolean) {
		const action = takeover ? 'takeover' : 'edit';
		const result = await requestDocument(action, this.path).catch(() => undefined);
		if (!result?.token) return false;
		if (this.disposed) {
			await requestDocument('close', this.path, { token: result.token }).catch(() => {});
			return false;
		}
		this.token = result.token;
		// Another program saved the file in the meantime. With unsaved edits here, saving reports that.
		if (result.revision !== this.snapshot?.revision && !this.dirty) {
			this.snapshot = result;
			this.loadSettings(result.document);
			this.content.load(result.document.content, true);
		}
		return true;
	}

	private loseLock() {
		this.token = '';
		this.content.setEditable(false);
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
			if (token !== this.token || !isExpired(error)) return;
			if (!(await this.reacquire()) && token === this.token) this.loseLock();
		}
	}
}
