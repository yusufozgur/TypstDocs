export function download(name: string, data: Blob) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(data);
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
