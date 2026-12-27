import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
	// Names the failed tests on the page of the GitHub run.
	reporter: process.env.CI ? [['list'], ['github']] : 'list',
	webServer: {
		command: 'pnpm build && node build/cli/index.js --no-open --port 4173',
		url: baseURL
	},
	use: {
		baseURL,
		launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
	},
	testDir: './tests/e2e'
});
