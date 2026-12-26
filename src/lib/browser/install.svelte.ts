// Chrome's event for offering installation. Other browsers only have a menu entry.
type InstallEvent = Event & { prompt: () => Promise<unknown> };

class Installation {
	offline = $state(false);
	// How much of the app, or of an update to it, has been downloaded.
	progress = $state<number>();
	updating = $state(false);
	#waiting = $state.raw<ServiceWorker>();
	#event = $state.raw<InstallEvent>();

	get available() {
		return !!this.#event;
	}

	get updateReady() {
		return !!this.#waiting;
	}

	// The browser may offer installation before the file list is open, so listen from the start.
	listen() {
		addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.#event = event as InstallEvent;
		});
		addEventListener('appinstalled', () => (this.#event = undefined));
		if (!('serviceWorker' in navigator)) return;
		navigator.serviceWorker
			.register('service-worker.js')
			.then((registration) => this.#follow(registration))
			.then(() => navigator.serviceWorker.ready)
			.then(() => (this.offline = true))
			.catch((error: unknown) => console.warn('TypstDocs will not work offline', error));
	}

	#follow(registration: ServiceWorkerRegistration) {
		const watch = () => {
			const worker = registration.installing;
			if (!worker) return;
			this.updating = !!registration.active;
			worker.addEventListener('statechange', () => {
				this.progress = undefined;
				this.#waiting = registration.waiting ?? undefined;
			});
		};
		this.#waiting = registration.waiting ?? undefined;
		watch();
		registration.addEventListener('updatefound', watch);
		navigator.serviceWorker.addEventListener('message', ({ data }: MessageEvent) => {
			const { progress } = data as { progress?: number };
			if (registration.installing) this.progress = progress;
		});
		// An installed app can stay open for days, and browsers check only when it starts.
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') registration.update().catch(() => {});
		});
	}

	// Starts the new version. The caller saves the open files first, because the page reloads.
	async update() {
		const worker = this.#waiting;
		if (!worker) return;
		const { port1, port2 } = new MessageChannel();
		const alone = new Promise((resolve) => {
			port1.onmessage = ({ data }) => resolve(data);
		});
		worker.addEventListener('statechange', () => {
			if (worker.state === 'activated') location.reload();
		});
		worker.postMessage('activate', [port2]);
		if (!(await alone)) throw new Error('Close the other TypstDocs windows and tabs first.');
	}

	// The browser accepts each event only once.
	async install() {
		const event = this.#event;
		this.#event = undefined;
		await event?.prompt();
	}
}

export const installation = new Installation();
