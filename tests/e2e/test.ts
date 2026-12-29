import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

// Slow machines draw frames late, and whatever waits for a frame can then come after the next key
// or click. SLOW_FRAMES=1 delays every frame, so that such a race fails each time.
export const test = base.extend<{ slowFrames: boolean }>({
	slowFrames: [!!process.env.SLOW_FRAMES, { option: true }],
	context: async ({ context, slowFrames }, use) => {
		if (slowFrames)
			await context.addInitScript(() => {
				const next = window.requestAnimationFrame.bind(window);
				window.requestAnimationFrame = (step) => window.setTimeout(() => next(step), 200);
				window.cancelAnimationFrame = (id) => window.clearTimeout(id);
			});
		await use(context);
	}
});
