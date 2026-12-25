// Chrome's event for offering installation. Other browsers only have a menu entry.
type InstallEvent = Event & { prompt: () => Promise<unknown> };

class Installation {
	offline = $state(false);
	#event = $state.raw<InstallEvent>();

	get available() {
		return !!this.#event;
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
			.then(() => navigator.serviceWorker.ready)
			.then(() => (this.offline = true))
			.catch((error: unknown) => console.warn('TypstDocs will not work offline', error));
	}

	// The browser accepts each event only once.
	async install() {
		const event = this.#event;
		this.#event = undefined;
		await event?.prompt();
	}
}

export const installation = new Installation();
