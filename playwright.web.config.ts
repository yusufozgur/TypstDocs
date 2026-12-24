import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4174/TypstDocs/';

// Tests the browser version. Build it first with pnpm build:web.
export default defineConfig({
	webServer: { command: 'node scripts/serve-web.ts 4174', url: baseURL },
	use: {
		baseURL,
		launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
	},
	testDir: './tests/web'
});
