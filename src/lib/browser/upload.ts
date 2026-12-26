// Folders and files that Git, Jujutsu and Syncthing keep for themselves.
const internal =
	/^(\.git|\.jj|\.stfolder.*|\.stversions|\.stignore|\.syncthing\..*\.tmp|~syncthing~.*\.tmp)$/;

export function isInternal(name: string) {
	return internal.test(name);
}

function decode(part: string) {
	try {
		return decodeURIComponent(part);
	} catch {
		return part;
	}
}

// Chrome on Android describes a file in a folder by its address in the phone's storage, such as
// tree/primary%3APapers/document/primary%3APapers%2Fimages%2Ffrog.svg for images/frog.svg.
function readable(path: string) {
	const [, tree, file] = /^\/?tree\/([^/]+)\/document\/(.+)$/.exec(path) ?? [];
	if (!tree) return path;
	const folder = decode(tree);
	const target = decode(file);
	// The top of the storage is only "primary:".
	const prefix = /[:/]$/.test(folder) ? folder : folder + '/';
	if (!target.startsWith(prefix)) return path;
	const name = folder.split(/[:/]/).at(-1);
	return (name ? name + '/' : '') + target.slice(prefix.length);
}

// Where to store a chosen file, or nothing for a file that is not part of the author's work.
export function uploadPath({
	name,
	webkitRelativePath
}: Pick<File, 'name' | 'webkitRelativePath'>) {
	const path = readable(webkitRelativePath || name);
	return path.split('/').some(isInternal) ? undefined : path;
}
