const key = 'typstdocs.comments';

// A personal view setting shared by all panes. The comments themselves belong to the manuscript.
class CommentView {
	shown = $state(true);

	load() {
		try {
			this.shown = localStorage.getItem(key) !== 'hidden';
		} catch {
			/* Storage can be disabled. */
		}
	}

	toggle() {
		this.shown = !this.shown;
		try {
			localStorage.setItem(key, this.shown ? 'shown' : 'hidden');
		} catch {
			/* Keep the setting in memory. */
		}
	}
}

export const commentView = new CommentView();
