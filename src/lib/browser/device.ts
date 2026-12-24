// Phones and tablets often download PDFs instead of showing them inside a page.
export function isMobile() {
	return (
		/Android|iPhone|iPad|Mobi/.test(navigator.userAgent) ||
		// iPads identify themselves as Macs, which have no touch screens.
		(navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
	);
}
