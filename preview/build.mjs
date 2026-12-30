/**
 * Builds a standalone preview page (preview/index.html + preview.js) that draws
 * the chart with the demo notes from an Obsidian vault, so the layout can be
 * eyeballed without installing anything.
 *
 *   node preview/build.mjs "/path/to/Obsidian Vault"
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

import esbuild from 'esbuild';

const VAULT = process.argv[2] ?? '/path/to/Your Vault';
const NOTES_DIR = path.join(VAULT, 'Physics/notes');
const IMAGE_DIR = path.join(VAULT, 'assets/portraits');

/** Minimal YAML frontmatter reader: `key: value`, quoted strings, `- item` lists. */
function parseFrontmatter(text) {
	const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
	if (!match) return {};
	const data = {};
	let listKey = null;
	for (const rawLine of match[1].split(/\r?\n/)) {
		const line = rawLine.trimEnd();
		if (!line.trim()) continue;
		const item = /^\s*-\s+(.*)$/.exec(line);
		if (item && listKey) {
			data[listKey].push(unquote(item[1]));
			continue;
		}
		const pair = /^([^:#][^:]*):\s*(.*)$/.exec(line);
		if (!pair) continue;
		const key = pair[1].trim();
		const value = pair[2].trim();
		if (value === '') {
			listKey = key;
			data[key] = [];
		} else {
			listKey = null;
			data[key] = unquote(value);
		}
	}
	for (const [key, value] of Object.entries(data)) {
		if (Array.isArray(value) && value.length === 0) data[key] = '';
	}
	return data;
}

function unquote(value) {
	const trimmed = value.trim();
	if (
		(trimmed.startsWith('"') && trimmed.endsWith('"')) ||
		(trimmed.startsWith("'") && trimmed.endsWith("'"))
	) {
		return trimmed.slice(1, -1);
	}
	if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
		return trimmed
			.slice(1, -1)
			.split(',')
			.map((part) => unquote(part))
			.filter(Boolean);
	}
	return trimmed;
}

const notes = [];
const images = {};

if (existsSync(NOTES_DIR)) {
	for (const name of await readdir(NOTES_DIR)) {
		if (!name.endsWith('.md')) continue;
		const text = await readFile(path.join(NOTES_DIR, name), 'utf8');
		notes.push({ path: name, frontmatter: parseFrontmatter(text) });
	}
}
if (existsSync(IMAGE_DIR)) {
	for (const name of await readdir(IMAGE_DIR)) {
		if (!/\.(png|jpe?g|webp|gif)$/i.test(name)) continue;
		images[name] = path.join(IMAGE_DIR, name);
	}
}

await writeFile(
	path.join(import.meta.dirname, 'demo-data.json'),
	JSON.stringify({ notes, images }, null, 2),
	'utf8',
);

await esbuild.build({
	entryPoints: [path.join(import.meta.dirname, 'preview.ts')],
	bundle: true,
	format: 'iife',
	target: 'es2018',
	outfile: path.join(import.meta.dirname, 'preview.js'),
	logLevel: 'info',
});

console.log(`preview ready: ${notes.length} notes, ${Object.keys(images).length} images`);
