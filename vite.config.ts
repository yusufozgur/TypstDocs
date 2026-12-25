import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import type { Adapter } from '@sveltejs/kit';
import { sveltekit } from '@sveltejs/kit/vite';

// Writes the version that runs without a server, for static hosting.
const browserOnly = process.env.VITE_BROWSER_ONLY === 'true';
const staticFiles: Adapter = {
	name: 'static-files',
	adapt(builder) {
		builder.rimraf('dist/web');
		builder.writeClient('dist/web');
		builder.writePrerendered('dist/web');
	}
};

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: browserOnly ? staticFiles : adapter(),
			// The only page links to files that scripts/build-web.sh adds later.
			prerender: { crawl: false }
		})
	],
	worker: { format: 'es' },
	test: {
		expect: { requireAssertions: true },
		include: ['tests/{unit,integration}/**/*.{test,spec}.{js,ts}']
	}
});
