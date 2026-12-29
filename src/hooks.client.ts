// Browsers offer crypto.randomUUID only over HTTPS and on localhost, but the development server can
// also be opened from another device over plain HTTP.
if (!('randomUUID' in crypto)) {
	Object.defineProperty(crypto, 'randomUUID', {
		value: () => {
			const bytes = crypto.getRandomValues(new Uint8Array(16));
			// The version and variant of a random UUID.
			bytes[6] = (bytes[6] & 0x0f) | 0x40;
			bytes[8] = (bytes[8] & 0x3f) | 0x80;
			const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
			return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/u, '$1-$2-$3-$4-');
		}
	});
}
