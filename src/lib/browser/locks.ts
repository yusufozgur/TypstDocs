export class LeaseExpired extends Error {
	constructor() {
		super('Editing permission expired.');
	}
}

// The browser releases these locks when a tab closes or crashes.
const held = new Map<string, { path: string; release: () => void }>();
let prefix = 'typstdocs:';

// Files in different folders can have the same path.
export function separateLocks(folder: string) {
	prefix = 'typstdocs:' + folder + ':';
}

export function isHeld(token: string, path: string) {
	return held.get(token)?.path === path;
}

export function assertHeld(token: string) {
	if (!held.has(token)) throw new LeaseExpired();
}

export function release(token: string) {
	held.get(token)?.release();
	held.delete(token);
}

// Returns a token, or nothing if another tab or pane is editing the file.
export function acquire(path: string, takeover: boolean) {
	return new Promise<string | undefined>((resolve) => {
		if (!takeover && [...held.values()].some((lock) => lock.path === path)) {
			resolve(undefined);
			return;
		}
		const token = crypto.randomUUID();
		// A reloaded page can ask before its previous worker has ended.
		const options = takeover ? { steal: true } : { signal: AbortSignal.timeout(1000) };
		navigator.locks
			.request(prefix + path, options, () => {
				const released = new Promise<void>((release) => held.set(token, { path, release }));
				resolve(token);
				return released;
			})
			.catch(() => {
				held.delete(token);
				resolve(undefined);
			});
	});
}

export async function anyLocked(paths: string[]) {
	const names = new Set(paths.map((path) => prefix + path));
	return ((await navigator.locks.query()).held ?? []).some(({ name }) => names.has(name ?? ''));
}
