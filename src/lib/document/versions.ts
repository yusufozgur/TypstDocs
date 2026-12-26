// Names the copy of a manuscript that the author replaced after it changed elsewhere, such as
// "paper (other version 2026-12-26 21.05.33).typdoc". Android does not allow colons.
export function otherVersion(path: string, now = new Date()) {
	const time = now.toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '.');
	return path.replace(/\.typdoc$/, ' (other version ' + time + ').typdoc');
}
