import { tick } from 'svelte';
import { imageFile } from '#lib/document/panels.js';
import { dirname } from '#lib/paths.js';
import { requestDocument } from '#lib/components/editor/api.js';
import { moveDrafts } from '#lib/components/editor/drafts.js';
import { requestFile } from './api.js';
import type { Explorer } from './explorer.svelte.js';
import { holdManuscripts } from './moved-references.js';

export type EditorHandle = {
	insert: (name: string, value?: string) => void;
	close: () => Promise<boolean>;
	save: () => Promise<boolean>;
	prepareMove: () => Promise<boolean>;
	jump: (position: number) => void;
	writable: () => boolean;
	usesMoved: (moved: (path: string) => string) => boolean;
	relocate: (moved: (path: string) => string) => void;
};
export type SourceHandle = { close: () => boolean; save: () => Promise<boolean> };

export function isManuscript(path: string) {
	return path.endsWith('.typdoc');
}

// The files in the file tabs and in the second pane.
export class OpenFiles {
	paths = $state<string[]>([]);
	active = $state('');
	split = $state('');
	// Whether the second pane has the focus.
	secondary = $state(false);
	// Grows when a BibTeX file may have changed.
	bibVersion = $state(0);
	private sourceImages = $state<string[]>([]);
	private moving = '';

	// The mounted editors. The page binds them.
	editors = Object.create(null) as Record<string, EditorHandle | undefined>;
	sources = Object.create(null) as Record<string, SourceHandle | undefined>;
	second = $state.raw<EditorHandle>();

	constructor(
		private readonly explorer: Explorer,
		private readonly workspaceId: () => string
	) {}

	// The file of the pane with the focus, which the sidebars describe.
	get current() {
		return this.secondary ? this.split : this.active;
	}

	get editor() {
		return this.secondary ? this.second : this.editors[this.active];
	}

	showsImage(path: string) {
		return imageFile.test(path) && !this.sourceImages.includes(path);
	}

	canSplit(path: string) {
		return !this.split && (isManuscript(path) || this.showsImage(path));
	}

	async unsplit(prepared = false) {
		if (!prepared && this.second && !(await this.second.close())) return false;
		this.split = '';
		this.secondary = false;
		return true;
	}

	open(path: string, asSource = false) {
		if (this.moving && (path === this.moving || path.startsWith(this.moving + '/'))) return;
		if (asSource && this.showsImage(path)) this.sourceImages.push(path);
		if (!this.paths.includes(path)) this.paths.push(path);
		this.active = path;
		this.secondary = false;
		this.explorer.selected = path;
	}

	async close(path: string, prepared = false) {
		if (!prepared && this.editors[path] && !(await this.editors[path].close())) return;
		if (!prepared && this.sources[path] && !this.sources[path].close()) return;
		const index = this.paths.indexOf(path);
		this.paths = this.paths.filter((p) => p !== path);
		if (this.active === path) {
			this.active = this.paths[index] ?? this.paths.at(-1) ?? '';
			this.explorer.selected = this.active || null;
		}
	}

	// Saves the open files at a path, or all of them.
	async save(within?: string) {
		for (const path of this.paths) {
			if (within !== undefined && path !== within && !path.startsWith(within + '/')) continue;
			const file = this.editors[path] ?? this.sources[path];
			if (file && !(await file.save())) throw new Error('Save or close ' + path + ' first.');
		}
		if (within === undefined && this.second && !(await this.second.save()))
			throw new Error('Save or close ' + this.split + ' first.');
	}

	async create(path: string, manuscript: boolean) {
		if (manuscript) await requestDocument('create', path);
		else await requestFile('create', path);
		this.open(path, !manuscript);
	}

	// The open manuscripts outside an entry. One can be open in both panes.
	private manuscripts(outside: (path: string) => boolean) {
		return [
			...this.paths.map((path) => ({ path, editor: this.editors[path] })),
			{ path: this.split, editor: this.second }
		].flatMap(({ path, editor }) =>
			editor && isManuscript(path) && outside(path) ? [{ path, editor }] : []
		);
	}

	// Renames an entry, also into another folder, and keeps its files open. Manuscripts that use
	// its files follow them. Without a name, moves it to the trash.
	async mutate(path: string, name?: string, folder = dirname(path)) {
		const contains = (file: string) => file === path || file.startsWith(path + '/');
		const originalActive = this.active;
		const originalSplit = this.split;
		const closed: string[] = [];
		let closedSplit = false;
		let moved = false;
		const destination = name === undefined ? path : (folder === '.' ? '' : folder + '/') + name;
		const place = (file: string) => (contains(file) ? destination + file.slice(path.length) : file);
		let held: Awaited<ReturnType<typeof holdManuscripts>> | undefined;
		this.moving = path;
		try {
			for (const file of this.paths.filter(contains)) {
				if (this.sources[file] && !(await this.sources[file].save()))
					throw new Error('Save or close the source editor before changing this entry.');
			}
			if (this.split && contains(this.split)) {
				if (this.second && !(await this.second.prepareMove()))
					throw new Error('Save pending manuscript and BibTeX edits before changing this entry.');
				await this.unsplit(true);
				closedSplit = true;
			}
			for (const file of this.paths.filter(contains)) {
				if (this.editors[file] && !(await this.editors[file].prepareMove()))
					throw new Error('Save pending manuscript and BibTeX edits before changing this entry.');
				await this.close(file, true);
				closed.push(file);
			}
			if (destination !== path) {
				const editing = this.manuscripts((file) => !contains(file)).filter(({ editor }) =>
					editor.writable()
				);
				for (const { path: file, editor } of editing)
					if (editor.usesMoved(place) && !(await editor.save()))
						throw new Error('Save or close ' + file + ' first.');
				held = await holdManuscripts(place, (file) => editing.some((item) => item.path === file));
			}
			await requestFile(name === undefined ? 'delete' : 'rename', path, { name, folder });
			moved = true;
			// The file has moved already, so a browser without storage is no reason to stop.
			await moveDrafts(this.workspaceId(), place).catch(() => {});
			for (const { editor } of this.manuscripts((file) => !contains(file))) editor.relocate(place);
			this.bibVersion += 1;
			await held?.update();
		} finally {
			await held?.release();
			this.moving = '';
			await tick();
			if (!moved || name !== undefined) {
				const updated = (file: string) => (moved ? place(file) : file);
				for (const file of closed) this.open(updated(file), this.sourceImages.includes(file));
				if (closedSplit && !this.sourceImages.includes(updated(originalSplit)))
					this.split = updated(originalSplit);
				if (this.paths.includes(updated(originalActive))) this.open(updated(originalActive));
			}
			if (moved) this.sourceImages = this.sourceImages.filter((file) => !contains(file));
		}
	}
}
