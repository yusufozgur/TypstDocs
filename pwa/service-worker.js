// Keeps the browser version on the device, so it also opens without a connection.
// scripts/build-web.sh replaces FILES with the path of every file of the site, with its
// SHA-256 and size.
const files = FILES;
const prefix = 'typstdocs-app-';
const name = prefix + 'VERSION';

// The hash is part of the key, so an update downloads only the files that changed.
const key = (path) =>
	new URL(path + '?sha256=' + encodeURIComponent(files[path].hash), location.href);

// Tells the open windows how much of this version has arrived.
async function report(percent) {
	const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
	for (const client of windows) client.postMessage({ progress: percent });
}

// Checks the hash here, because the browser's own check would hide the progress.
async function download(path, received) {
	const response = await fetch(new URL(path, location.href), { cache: 'no-cache' });
	if (!response.ok) throw new Error('Cannot download ' + path);
	const chunks = [];
	const reader = response.body.getReader();
	for (let part = await reader.read(); !part.done; part = await reader.read()) {
		chunks.push(part.value);
		received(part.value.length);
	}
	const file = new Blob(chunks);
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
	if (btoa(String.fromCharCode(...digest)) !== files[path].hash)
		throw new Error('Unexpected contents of ' + path);
	const type = response.headers.get('Content-Type') ?? 'application/octet-stream';
	return new Response(file, { headers: { 'Content-Type': type } });
}

async function storeAll() {
	const cache = await caches.open(name);
	const missing = [];
	await Promise.all(
		Object.keys(files).map(async (path) => {
			const kept = await caches.match(key(path));
			if (kept) await cache.put(key(path), kept);
			else missing.push(path);
		})
	);
	const total = missing.reduce((sum, path) => sum + files[path].size, 0);
	let done = 0;
	let shown = -1;
	function received(bytes) {
		done += bytes;
		const percent = Math.min(100, Math.floor((100 * done) / total));
		if (percent > shown) void report((shown = percent));
	}
	await Promise.all(
		missing.map(async (path) => cache.put(key(path), await download(path, received)))
	);
}

// A new version waits until every window of the old one is closed, so versions never mix.
addEventListener('install', (event) => event.waitUntil(storeAll()));

// The author can also start it from the only open window, which then reloads.
addEventListener('message', (event) => {
	if (event.data !== 'activate') return;
	const { href } = new URL('./', location.href);
	event.waitUntil(
		clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
			const alone = windows.filter(({ url }) => url.startsWith(href)).length < 2;
			event.ports[0].postMessage(alone);
			if (alone) return skipWaiting();
		})
	);
});

// Manuscripts are in IndexedDB. This deletes only older copies of the app.
addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((names) =>
				Promise.all(
					names
						.filter((other) => other.startsWith(prefix) && other !== name)
						.map((other) => caches.delete(other))
				)
			)
	);
});

addEventListener('fetch', (event) => {
	const { method, url } = event.request;
	const { href } = new URL('./', location.href);
	if (method !== 'GET' || !url.startsWith(href)) return;
	const path = decodeURIComponent(new URL(url).pathname.slice(new URL(href).pathname.length));
	const file = path || 'index.html';
	if (!Object.hasOwn(files, file)) return;
	event.respondWith(
		caches
			.open(name)
			.then((cache) => cache.match(key(file)))
			.then((response) => response ?? fetch(event.request))
	);
});
