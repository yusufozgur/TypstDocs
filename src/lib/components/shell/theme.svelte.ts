const key = 'typstdocs.theme';
const query = '(prefers-color-scheme: dark)';

// app.html applies the same choice before the page first appears.
class Theme {
	dark = $state(false);

	listen() {
		const media = matchMedia(query);
		const update = () => {
			let chosen: string | null = null;
			try {
				chosen = localStorage.getItem(key);
			} catch {
				/* Storage can be disabled. */
			}
			this.apply(chosen ? chosen === 'dark' : media.matches);
		};
		update();
		media.addEventListener('change', update);
		window.addEventListener('storage', update);
		return () => {
			media.removeEventListener('change', update);
			window.removeEventListener('storage', update);
		};
	}

	toggle() {
		this.apply(!this.dark);
		try {
			// Choosing the theme of the device makes the page follow the device again.
			if (this.dark === matchMedia(query).matches) localStorage.removeItem(key);
			else localStorage.setItem(key, this.dark ? 'dark' : 'light');
		} catch {
			/* Keep the choice until the page closes. */
		}
	}

	private apply(dark: boolean) {
		this.dark = dark;
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
		document
			.querySelector('meta[name="theme-color"]')
			?.setAttribute('content', dark ? '#1e1e1e' : '#ffffff');
	}
}

export const theme = new Theme();
