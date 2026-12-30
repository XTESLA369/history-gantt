/**
 * Builds a standalone preview page (preview/index.html + preview.js) that draws
 * the chart with real notes from an Obsidian vault, so the layout can be
 * eyeballed without installing anything.
 *
 *   node preview/build.mjs                       # built-in demo data, no vault needed
 *   node preview/build.mjs "/path/to/Your Vault" # draw your own notes instead
 *
 * With a vault the notes are discovered by their frontmatter (`creatorborn` /
 * `creatorname`), so renaming or moving folders inside the vault does not break
 * the preview.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import esbuild from 'esbuild';

// No vault path → the built-in demo notes are used, so `npm run preview`
// works in a fresh clone.
const VAULT = process.argv[2] ?? process.env.OBSIDIAN_VAULT ?? '';

const SKIP_DIRS = new Set(['.obsidian', '.trash', '.git', 'node_modules', '.stfolder']);
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;
const MAX_DEPTH = 8;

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

/** A tiny SVG portrait so the demo has thumbnails without shipping images. */
function avatarDataUri(label) {
	const glyph = [...label.trim()][0] ?? '·';
	const hue = [...label].reduce((total, ch) => total + (ch.codePointAt(0) ?? 0), 0) % 360;
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72">` +
		`<rect width="72" height="72" rx="12" fill="hsl(${hue} 52% 46%)"/>` +
		`<text x="36" y="48" font-family="-apple-system, 'PingFang SC', sans-serif" font-size="34" ` +
		`fill="#fff" text-anchor="middle">${glyph}</text></svg>`;
	return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function loadBuiltInDemo() {
	const file = path.join(import.meta.dirname, 'demo-notes.json');
	for (const note of JSON.parse(readFileSync(file, 'utf8'))) {
		const link = `${note.path}.png`;
		images[link] = avatarDataUri(note.frontmatter.creatorname ?? note.path);
		note.frontmatter.image = `[[${link}]]`;
		notes.push(note);
	}
}

async function walk(dir, depth) {
	if (depth > MAX_DEPTH) return;
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		if (entry.isDirectory()) {
			if (SKIP_DIRS.has(entry.name)) continue;
			await walk(path.join(dir, entry.name), depth + 1);
			continue;
		}
		const full = path.join(dir, entry.name);
		if (IMAGE_EXT.test(entry.name)) {
			images[entry.name] ??= full;
			continue;
		}
		if (!entry.name.endsWith('.md')) continue;
		let text;
		try {
			text = await readFile(full, 'utf8');
		} catch {
			continue;
		}
		const frontmatter = parseFrontmatter(text);
		if (!('creatorborn' in frontmatter || 'creatorname' in frontmatter)) continue;
		notes.push({ path: entry.name, frontmatter });
	}
}

if (VAULT) {
	await walk(VAULT, 0);
} else {
	loadBuiltInDemo();
}
notes.sort((a, b) => a.path.localeCompare(b.path, 'zh-Hans-CN'));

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

console.log(
	`preview ready: ${notes.length} notes, ${Object.keys(images).length} images ` +
		`(${VAULT ? `vault: ${VAULT}` : 'built-in demo data'})`,
);
