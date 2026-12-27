// Text fields only know "\n". Returns the text for the field, and the line ending of the file.
export function forTextField(text: string) {
	return { text: text.replace(/\r\n?/g, '\n'), eol: text.includes('\r\n') ? '\r\n' : '\n' };
}

export function forFile(text: string, eol: string) {
	return text.replaceAll('\n', eol);
}
