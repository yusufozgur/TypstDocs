// Keeps the browser version on the device, so it also opens without a connection.
// scripts/build-web.sh replaces FILES with the path and SHA-256 of every file of the site.
const files = FILES;
const prefix = 'typstdocs-app-';
const name = prefix + 'VERSION';

// The hash is part of the key, so an update downloads only the files that changed.
const key = (path) => new URL(path + '?sha256=' + encodeURIComponent(files[path]), location.href);

async function store(cache, path) {
	const kept = await caches.match(key(path));
	const response =
		kept ??
		(await fetch(new URL(path, location.href), {
			cache: 'no-cache',
			integrity: 'sha256-' + files[path]
		}));
	if (!response.ok) throw new Error('Cannot download ' + path);
	await cache.put(key(path), response);
}

// A new version waits until every window of the old one is closed, so versions never mix.
addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(name)
			.then((cache) => Promise.all(Object.keys(files).map((path) => store(cache, path))))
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
