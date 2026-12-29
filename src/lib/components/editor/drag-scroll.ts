// How close to an edge the pointer starts to scroll, in pixels.
const zone = 80;
const [slowest, fastest] = [80, 1600];

// Scrolls an area while something is dragged near its upper or lower edge or past it, faster toward
// the edge. Browsers do this only in a thin strip, which the toolbar covers at the top. Returns a
// function that stops this.
export function scrollDuringDrag(area: HTMLElement, header: () => Element | null) {
	// In pixels per second, upward if negative.
	let speed = 0;
	let frame = 0;
	let last = 0;
	let position = 0;
	// Browsers repeat dragover while the pointer rests. Without it, the drag has left the window.
	let seen = 0;

	function stop() {
		cancelAnimationFrame(frame);
		frame = speed = 0;
	}
	function step(now: number) {
		if (now - seen > 600) return stop();
		// The browser rounds the position, which would swallow slow movements.
		if (Math.abs(area.scrollTop - position) > 1) position = area.scrollTop;
		position += (speed * Math.min(50, now - last)) / 1000;
		position = Math.max(0, Math.min(area.scrollHeight - area.clientHeight, position));
		area.scrollTop = position;
		last = now;
		frame = requestAnimationFrame(step);
	}
	function over({ clientX: x, clientY: y }: DragEvent) {
		const box = area.getBoundingClientRect();
		const top = Math.max(box.top, header()?.getBoundingClientRect().bottom ?? 0);
		// Low panes keep a part that does not scroll.
		const reach = Math.min(zone, (box.bottom - top) / 4);
		const above = top + reach - y;
		const below = y - (box.bottom - reach);
		const depth = Math.min(1, Math.max(above, below) / reach);
		if (!box.height || x < box.left || x > box.right || depth <= 0) return stop();
		speed = (slowest + (fastest - slowest) * depth ** 2) * (above > below ? -1 : 1);
		seen = performance.now();
		if (frame) return;
		last = seen;
		position = area.scrollTop;
		frame = requestAnimationFrame(step);
	}

	const events = new AbortController();
	// The editor stops some of these events, so listen before it.
	const options = { capture: true, signal: events.signal };
	window.addEventListener('dragover', over, options);
	window.addEventListener('drop', stop, options);
	window.addEventListener('dragend', stop, options);
	return () => {
		events.abort();
		stop();
	};
}
