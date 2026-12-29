// Drawn on a 24 by 24 grid.
export const icons = {
	chevron: 'm6 9 6 6 6-6',
	bulletList: 'M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01',
	orderedList:
		'M11 6h10M11 12h10M11 18h10M3.5 4.5l2-1.5v7M3 16c0-2.7 4.5-2.7 4.5 0 0 1.7-4.5 3-4.5 5h4.5',
	quote: 'M4 6v12M9 8h4v4c0 2-1 3-3 4m6-8h4v4c0 2-1 3-3 4',
	code: 'm8 6-6 6 6 6m8-12 6 6-6 6',
	table: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16m6-16v16',
	tableActions: 'M3 5h12v14H3zm0 5h12m-7-5v14m11-10 2 2-2 2',
	undo: 'm8 5-5 5 5 5m-5-5h12a5 5 0 0 1 0 10h-3',
	redo: 'm16 5 5 5-5 5m5-5H9a5 5 0 0 0 0 10h3',
	find: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.8 4.2L21 21',
	preview: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
	edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
	takeControl: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0m-4 7v3',
	zoom: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.8 4.2L21 21M10 7.5v5M7.5 10h5',
	figures: 'M3 5h9M3 10h9M3 15h9M3 20h9M15 5h6v10h-6z',
	files: 'M3 5h6l2 3h10v11H3z',
	outline: 'M4 6h12M8 12h12M8 18h9',
	elements: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM16.75 13.5V20M13.5 16.75H20',
	sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4',
	moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
	settings:
		'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
	link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6',
	comment: 'M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5',
	title: 'M5 7V5h14v2M12 5v14M9 19h6',
	h1: 'M4 6v12M12 6v12M4 12h8M16 10l3-2v10',
	h2: 'M4 6v12M12 6v12M4 12h8M16 11c0-3.5 5-3.5 5-.5 0 2-5 4-5 7.5h5',
	h3: 'M4 6v12M12 6v12M4 12h8M16 9.5c.6-2.3 5-2 5 .8 0 1.7-1.4 2.3-2.6 2.3 1.4 0 2.8.7 2.8 2.6 0 3.2-4.6 3.6-5.4 1',
	paragraph: 'M13 5v14M17 5v14M19 5h-9a4 4 0 0 0 0 8h3',
	authors: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4.5 3.5-7 8-7s8 2.5 8 7',
	abstract: 'M4 4h16v16H4zM8 9h8M8 12h8M8 15h5',
	contents: 'M4 6h.01M4 12h.01M4 18h.01M8 6h8M8 12h8M8 18h8M20 6h.01M20 12h.01M20 18h.01',
	figure: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15.5 8.5h.01',
	equation: 'M18 7V5H6l6 7-6 7h12v-2',
	bibliography: 'M5 4h14v16H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6',
	footnote: 'M3 6h8M3 11h8M3 16h14M17 4v7M14 5.7l6 3.6M20 5.7l-6 3.6'
} as const;

export type IconName = keyof typeof icons;
