import type { Handle } from '@sveltejs/kit/hooks';

// Only the page itself may change files. Other sites cannot send JSON without asking first, and
// their requests carry another origin.
export const handle: Handle = ({ event, resolve }) => {
	const { request, url, route } = event;
	if (
		route.id?.startsWith('/api/') &&
		!['GET', 'HEAD'].includes(request.method) &&
		(request.headers.get('origin') !== url.origin ||
			request.headers.get('content-type') !== 'application/json')
	)
		return new Response(null, { status: 403 });
	return resolve(event);
};
