import { randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tryLock } from 'fs-native-extensions';

export class DocumentBusy extends Error {
	constructor() {
		super('Another editor holds this document.');
	}
}

export class LeaseExpired extends Error {
	constructor() {
		super('Editing permission expired.');
	}
}

export function isSidecar(name: string) {
	return name.startsWith('.') && /\.(typdoc|bib)\.lock$|^\.typstdocs-source-.*\.lock$/i.test(name);
}

export function lockPath(file: string) {
	const name = basename(file);
	const prefix = /\.(typdoc|bib)$/i.test(name) ? '.' : '.typstdocs-source-';
	return join(dirname(file), prefix + name + '.lock');
}

export function assertSidecarIdle(path: string) {
	let fd: number;
	try {
		fd = openSync(path, constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
		throw error;
	}
	try {
		if (!fstatSync(fd).isFile() || !tryLock(fd)) throw new DocumentBusy();
	} finally {
		closeSync(fd);
	}
}

function sidecar(file: string) {
	const path = lockPath(file);
	const fd = openSync(
		path,
		constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK,
		0o600
	);
	try {
		const held = fstatSync(fd, { bigint: true });
		if (!held.isFile() || held.size !== 0n || held.nlink > 1n)
			throw new Error('Unexpected lockfile contents or type.');
		function current() {
			const entry = lstatSync(path, { bigint: true, throwIfNoEntry: false });
			return entry?.dev === held.dev && entry.ino === held.ino;
		}
		// A previous owner may have unlinked our open descriptor before we locked it.
		if (!tryLock(fd) || !current()) throw new DocumentBusy();
		return {
			current,
			release() {
				try {
					// Unlink while still locked. A replacement belongs to another owner.
					if (current() && fstatSync(fd).size === 0) unlinkSync(path);
				} finally {
					closeSync(fd);
				}
			}
		};
	} catch (error) {
		closeSync(fd);
		throw error;
	}
}

type Lease = { lock: ReturnType<typeof sidecar>; token: string; timer: NodeJS.Timeout };
type State = { leases: Map<string, Lease>; queue: Map<string, Promise<void>> };
// Vite reevaluates server modules after edits. Held locks must outlive the module instance.
const shared = globalThis as unknown as { typstdocsLocks?: State };
const initialized = !!shared.typstdocsLocks;
const { leases, queue }: State = (shared.typstdocsLocks ??= {
	leases: new Map(),
	queue: new Map()
});

export async function exclusive<T>(file: string, action: () => Promise<T> | T) {
	const previous = queue.get(file) ?? Promise.resolve();
	const result = previous.then(action);
	const tail = result.then(
		() => {},
		() => {}
	);
	queue.set(file, tail);
	try {
		return await result;
	} finally {
		if (queue.get(file) === tail) queue.delete(file);
	}
}

export function withFileLock<T>(file: string, action: () => Promise<T> | T) {
	return exclusive(file, async () => {
		const lock = sidecar(file);
		try {
			return await action();
		} finally {
			lock.release();
		}
	});
}

function drop(file: string, lease: Lease) {
	clearTimeout(lease.timer);
	leases.delete(file);
	lease.lock.release();
}

// Synchronous cleanup also runs after the CLI drains HTTP connections on SIGTERM.
if (!initialized)
	process.once('exit', () => {
		for (const [file, lease] of leases) {
			try {
				drop(file, lease);
			} catch (error) {
				console.error('Lock cleanup failed', error);
			}
		}
	});

export function acquire<T>(file: string, takeover: boolean, load: () => Promise<T>) {
	return exclusive(file, async () => {
		const old = leases.get(file);
		if (old && !takeover) throw new DocumentBusy();
		const lock = old?.lock ?? sidecar(file);
		try {
			const snapshot = await load();
			if (!lock.current()) throw new DocumentBusy();
			const token = randomUUID();
			const timer = setTimeout(() => {
				void exclusive(file, () => {
					const active = leases.get(file);
					if (active?.token === token) drop(file, active);
				}).catch((error: unknown) => console.error('Lock expiry failed', error));
			}, 30000).unref();
			if (old) clearTimeout(old.timer);
			leases.set(file, { lock, token, timer });
			return { ...snapshot, token };
		} catch (error) {
			if (!old) lock.release();
			throw error;
		}
	});
}

export function fileFor(token: string) {
	for (const [file, lease] of leases) if (lease.token === token) return file;
	throw new LeaseExpired();
}
export function withLease<T>(file: string, token: string, action: () => Promise<T> | T) {
	return exclusive(file, () => {
		const lease = leases.get(file);
		if (!lease || lease.token !== token || !lease.lock.current()) throw new LeaseExpired();
		lease.timer.refresh();
		return action();
	});
}

export function release(file: string, token: string) {
	return exclusive(file, () => {
		const lease = leases.get(file);
		if (lease?.token === token) drop(file, lease);
	});
}
