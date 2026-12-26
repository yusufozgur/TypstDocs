import { expect, test } from 'vitest';
import { uploadPath } from '../../src/lib/browser/upload.js';

const path = (webkitRelativePath: string, name = 'file') =>
	uploadPath({ name, webkitRelativePath });

test('keeps the names and folders of uploaded files', () => {
	expect(path('', 'paper.typdoc')).toBe('paper.typdoc');
	expect(path('Papers/images/frog.svg')).toBe('Papers/images/frog.svg');
	expect(path('tree/notes.typ')).toBe('tree/notes.typ');
	expect(path('Papers/100%.txt')).toBe('Papers/100%.txt');
});

test('reads the addresses that Android gives instead of paths', () => {
	const folder = 'tree/primary%3ASync%2Ffiles%2FMs_Thesis/document/primary%3ASync%2Ffiles%2F';
	expect(path(folder + 'Ms_Thesis%2Fthesis.typdoc')).toBe('Ms_Thesis/thesis.typdoc');
	expect(path(folder + 'Ms_Thesis%2Fimages%2FMy%20plot%C3%BC.png')).toBe(
		'Ms_Thesis/images/My plotü.png'
	);
	expect(path('tree/primary%3APapers/document/primary%3APapers%2Fa.bib')).toBe('Papers/a.bib');
	expect(path('tree/primary%3A/document/primary%3APapers%2Fa.bib')).toBe('Papers/a.bib');
	// An address that does not name the folder is kept, so no file is dropped.
	expect(path('tree/primary%3APapers/document/msf%3A12')).toBe(
		'tree/primary%3APapers/document/msf%3A12'
	);
});

test('leaves out the files of Git, Jujutsu and Syncthing', () => {
	for (const file of [
		'.git/config',
		'.jj/repo/store/type',
		'.stfolder/marker',
		'.stversions/paper.typdoc',
		'.stignore',
		'images/.syncthing.frog.svg.tmp',
		'images/~syncthing~frog.svg.tmp'
	]) {
		expect(path('Papers/' + file)).toBeUndefined();
		expect(
			path('tree/primary%3APapers/document/' + encodeURIComponent('primary:Papers/' + file))
		).toBeUndefined();
	}
	// Syncthing keeps an author's conflicting edits in such files.
	const conflict = 'Papers/paper.sync-conflict-20261226-075500-ABCDEFG.typdoc';
	expect(path(conflict)).toBe(conflict);
	expect(path('Papers/.gitignore')).toBe('Papers/.gitignore');
});
