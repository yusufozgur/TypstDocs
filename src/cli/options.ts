import { realpath, stat } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { parseArgs } from 'node:util';

export async function parseOptions(args: string[]) {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			help: { type: 'boolean', short: 'h' },
			version: { type: 'boolean', short: 'v' },
			'no-open': { type: 'boolean' },
			port: { type: 'string', short: 'p' }
		}
	});
	if (values.help) return 'help' as const;
	if (values.version) return 'version' as const;
	if (positionals.length > 1) throw new Error('Expected one directory or .typdoc file.');
	const port = Number(values.port ?? 0);
	if (values.port !== undefined && (!/^\d+$/.test(values.port) || port < 1 || port > 65535))
		throw new Error('Expected a port from 1 to 65535.');
	const target = await realpath(positionals[0] ?? '.');
	const info = await stat(target);
	if (!info.isDirectory() && !(info.isFile() && target.endsWith('.typdoc')))
		throw new Error('Expected a directory or .typdoc file.');
	return {
		root: info.isDirectory() ? target : dirname(target),
		document: info.isFile() ? basename(target) : undefined,
		port,
		open: !values['no-open']
	};
}
