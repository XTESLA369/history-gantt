/**
 * Turns Bases entries into the plain data the renderer draws.
 *
 * This is where the "bar label is stuck on the file name" problem is solved:
 * every piece of text on the chart comes from a property id or a small
 * `{property}` template, never from the note name unless you ask for it.
 */

import type { BasesPropertyId } from 'obsidian';

import { buildColorMap, contrastText, DEFAULT_PALETTE, FALLBACK_COLOR, rowPalette } from './colors.ts';
import { padDomain, parseDateInput } from './dates.ts';
import { sortRows, type SortMode, type TimeRange } from './layout.ts';

/** The bits of `BasesEntry` / `TFile` this module needs (duck-typed for tests). */
export interface EntryLike {
	file: {
		path: string;
		basename?: string;
		name?: string;
		extension?: string;
	};
	getValue(propertyId: BasesPropertyId): unknown;
}

export interface GanttConfig {
	/** Bar start (e.g. `note.creatorborn`). Required — no bars without it. */
	startProperty: BasesPropertyId | null;
	/** Bar end (e.g. `note.creatordeath`); missing value renders a point. */
	endProperty: BasesPropertyId | null;
	/** Property whose date draws a vertical event marker (e.g. `note.publishdate`). */
	markerProperty: BasesPropertyId | null;
	/** Text shown on/beside the bar. Falls back to `labelTemplate`, then the file name. */
	labelProperty: BasesPropertyId | null;
	/** `{creatorname} · {publishdate}` — wins over `labelProperty` when set. */
	labelTemplate: string;
	markerLabelProperty: BasesPropertyId | null;
	markerLabelTemplate: string;
	/** Property that decides the colour of a bar (e.g. `note.creationtype`). */
	colorProperty: BasesPropertyId | null;
	colorMode: 'property' | 'row' | 'none';
	/** Property holding the portrait (e.g. `note.image`). */
	imageProperty: BasesPropertyId | null;
	/** Extra text appended to the hover tooltip (e.g. `note.introduction`). */
	tooltipProperty: BasesPropertyId | null;
	/** Text for the left column, when the bar label lives somewhere else. */
	leftColumnProperty: BasesPropertyId | null;
	/** `{creatorname}` — wins over `leftColumnProperty` when set. */
	leftColumnTemplate: string;
	sort: SortMode;
}

export interface GanttRow {
	id: string;
	path: string;
	title: string;
	subtitle: string;
	startT: number;
	endT: number;
	startLabel: string;
	endLabel: string;
	/** True when start and end are the same instant: draws a dot, not a bar. */
	point: boolean;
	colorKey: string;
	color: string;
	textColor: string;
	imageLink: string;
	imagePath: string | null;
	/** Free text for the left column (any frontmatter property). */
	leftText: string;
	tooltip: string;
	groupLabel: string | null;
}

export interface GanttMarker {
	id: string;
	path: string;
	label: string;
	/** Date text shown in the tooltip, e.g. `1785`. */
	dateLabel: string;
	t: number;
	colorKey: string;
	color: string;
	tooltip: string;
}

export interface GanttData {
	rows: GanttRow[];
	markers: GanttMarker[];
	/** Every distinct colour key with its colour, for the legend. */
	legend: Array<{ key: string; color: string }>;
	/** Unpadded data range; `null` when nothing could be placed. */
	range: TimeRange | null;
	/** Human readable hints for the empty state (missing property, bad dates…). */
	warnings: string[];
	resolved: boolean;
}

export interface GanttExtractionInput {
	config: GanttConfig;
	groups: Array<{ label: string | null; entries: EntryLike[] }>;
	palette?: string[];
	overrides?: Record<string, string>;
	/** Resolves a link text to a vault file path; supplied by the view. */
	resolveImage?: (linkText: string, sourcePath: string) => string | null;
}

/** Text of any Bases value, including lists. */
export function valueToText(value: unknown): string {
	if (value === null || value === undefined) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	if (Array.isArray(value)) {
		return value
			.map((item) => valueToText(item).trim())
			.filter(Boolean)
			.join(', ');
	}
	const list = value as { get?: (index: number) => unknown; length?: () => number };
	if (typeof list.get === 'function' && typeof list.length === 'function') {
		const parts: string[] = [];
		try {
			for (let i = 0; i < list.length(); i++) {
				const text = valueToText(list.get(i)).trim();
				if (text) parts.push(text);
			}
		} catch {
			/* not really a list */
		}
		return parts.join(', ');
	}
	// A Bases `Value` only promises a meaningful `toString()`.
	const textual = value as { toString?: () => string };
	if (typeof textual.toString !== 'function') return '';
	const text = textual.toString();
	return text === 'null' || text === 'undefined' ? '' : text;
}

/** `[[pics/a.png|alt]]` → `pics/a.png`; anything else is returned trimmed. */
export function normalizeLinkText(raw: string): string {
	let text = (raw ?? '').trim();
	text = text.replace(/^!?\[\[/, '').replace(/\]\]$/, '');
	const pipe = text.indexOf('|');
	if (pipe >= 0) text = text.slice(0, pipe);
	text = text.trim();
	return text === '无' || text === 'null' || text === '-' ? '' : text;
}

const TOKEN = /\{\{?\s*([^{}]+?)\s*\}?\}/g;

// Separators a template may leave dangling when a placeholder comes back empty
// (`{creatorname} · {publishdate}` → `安培 ·`).
const LEADING_SEPARATORS = /^[\s·•|,→←—–]+/;
const TRAILING_SEPARATORS = /[\s·•|,→←—–]+$/;
const REPEATED_SEPARATORS = /\s*([·•|,])(?:\s*[·•|,])+/g;

/** Tidies up a rendered template without touching the values themselves. */
export function cleanTemplateText(text: string): string {
	return text
		.replace(/[ \t]{2,}/g, ' ')
		.replace(REPEATED_SEPARATORS, ' $1 ')
		.replace(LEADING_SEPARATORS, '')
		.replace(TRAILING_SEPARATORS, '')
		.trim();
}

function propertyText(entry: EntryLike, propertyId: string): string {
	try {
		return valueToText(entry.getValue(propertyId as BasesPropertyId)).trim();
	} catch {
		return '';
	}
}

/** Resolves `{creatorname}` / `{note.creatorname}` / `{file.name}` against an entry. */
export function resolveTemplate(template: string, entry: EntryLike): string {
	return cleanTemplateText(template.replace(TOKEN, (_match, rawKey: string) => {
		const key = rawKey.trim();
		if (!key) return '';
		const file = entry.file;
		switch (key) {
			case 'file.name':
				return file.name ?? '';
			case 'file.basename':
				return file.basename ?? '';
			case 'file.path':
				return file.path;
			case 'file.folder':
				return file.path.split('/').slice(0, -1).join('/');
			case 'file.ext':
				return file.extension ?? '';
			default:
				break;
		}
		if (key.startsWith('file.') || key.startsWith('note.') || key.startsWith('formula.')) {
			return propertyText(entry, key);
		}
		return propertyText(entry, `note.${key}`) || propertyText(entry, `formula.${key}`);
	}));
}

/** Same as {@link labelFor} but without the file-name fallback. */
function optionalText(entry: EntryLike, property: BasesPropertyId | null, template: string): string {
	const trimmed = template.trim();
	if (trimmed) {
		const rendered = resolveTemplate(trimmed, entry).trim();
		if (rendered) return rendered;
	}
	return property ? propertyText(entry, property) : '';
}

function labelFor(entry: EntryLike, property: BasesPropertyId | null, template: string): string {
	const trimmedTemplate = template.trim();
	if (trimmedTemplate) {
		const rendered = resolveTemplate(trimmedTemplate, entry).trim();
		if (rendered) return rendered;
	}
	if (property) {
		const text = propertyText(entry, property);
		if (text) return text;
	}
	return entry.file.basename ?? entry.file.name ?? entry.file.path;
}

function colorKeyOf(entry: EntryLike, config: GanttConfig): string {
	if (config.colorMode !== 'property' || !config.colorProperty) return '';
	const raw = propertyText(entry, config.colorProperty);
	if (!raw) return '';
	// A list value like `公式定义, 实验发现` still has to map to one colour.
	return raw.split(/,\s*/)[0].trim();
}

export function extractGanttData(input: GanttExtractionInput): GanttData {
	const { config } = input;
	const warnings: string[] = [];
	const palette = input.palette && input.palette.length > 0 ? input.palette : DEFAULT_PALETTE;
	const overrides = input.overrides ?? {};

	type RowDraft = Omit<GanttRow, 'color' | 'textColor'>;

	const drafts: RowDraft[] = [];
	const allMarkers: Array<Omit<GanttMarker, 'color'>> = [];
	let badDates = 0;
	let missingStart = 0;

	for (const group of input.groups) {
		for (const entry of group.entries) {
			const markerDate = config.markerProperty ? parseDateInput(safeValue(entry, config.markerProperty)) : null;
			if (markerDate) {
				const label = labelFor(entry, config.markerLabelProperty, config.markerLabelTemplate);
				allMarkers.push({
					id: `marker:${entry.file.path}`,
					path: entry.file.path,
					label,
					dateLabel: markerDate.label,
					t: markerDate.t,
					colorKey: colorKeyOf(entry, config),
					tooltip: tooltipFor(label, [markerDate.label], entry, config),
				});
			} else if (config.markerProperty && safeValue(entry, config.markerProperty) !== null) {
				const raw = propertyText(entry, config.markerProperty);
				if (raw) badDates++;
			}

			if (!config.startProperty) continue;
			const start = parseDateInput(safeValue(entry, config.startProperty));
			if (!start) {
				const raw = propertyText(entry, config.startProperty);
				if (!raw) missingStart++;
				else badDates++;
				continue;
			}

			const endRaw = config.endProperty ? parseDateInput(safeValue(entry, config.endProperty)) : null;
			let endT = endRaw ? endRaw.t : start.t;
			let endLabel = endRaw ? endRaw.label : '';
			if (endT < start.t) {
				// Death before birth (or a typo): keep the note visible, draw a point.
				endT = start.t;
				endLabel = '';
			}
			const point = Math.abs(endT - start.t) < 1e-6;
			const title = labelFor(entry, config.labelProperty, config.labelTemplate);
			const imageLink = config.imageProperty
				? normalizeLinkText(propertyText(entry, config.imageProperty))
				: '';
			const imagePath =
				imageLink && input.resolveImage ? input.resolveImage(imageLink, entry.file.path) : null;
			const dateText = point ? start.label : `${start.label} – ${endLabel}`;

			drafts.push({
				id: `row:${entry.file.path}`,
				path: entry.file.path,
				title,
				subtitle: dateText,
				startT: start.t,
				endT,
				startLabel: start.label,
				endLabel: endLabel || start.label,
				point,
				colorKey: colorKeyOf(entry, config),
				imageLink,
				imagePath,
				leftText: optionalText(entry, config.leftColumnProperty, config.leftColumnTemplate),
				tooltip: tooltipFor(title, [dateText], entry, config),
				groupLabel: group.label,
			});
		}
	}

	// --- colours --------------------------------------------------------------
	const keys = new Set<string>();
	for (const draft of drafts) if (draft.colorKey) keys.add(draft.colorKey);
	for (const marker of allMarkers) if (marker.colorKey) keys.add(marker.colorKey);
	const colorMap =
		config.colorMode === 'property' ? buildColorMap(keys, palette, overrides) : new Map<string, string>();

	const rows: GanttRow[] = drafts.map((row) => ({
		...row,
		color: FALLBACK_COLOR,
		textColor: '#ffffff',
	}));

	const sorted = sortRows(rows, config.sort);
	const rowColors = config.colorMode === 'row' ? rowPalette(sorted.length, palette) : palette;
	sorted.forEach((row, index) => {
		if (config.colorMode === 'none') {
			row.color = FALLBACK_COLOR;
		} else if (config.colorMode === 'row') {
			row.color = overrides[row.colorKey] ?? rowColors[index % rowColors.length];
		} else {
			row.color = (row.colorKey && colorMap.get(row.colorKey)) || FALLBACK_COLOR;
		}
		row.textColor = contrastText(row.color);
	});

	// In per-row mode an event marker borrows the colour of the row it came from,
	// so `publishdate` of 库仑定律 is drawn in 库仑's colour.
	const colorByPath = new Map<string, string>();
	for (const row of sorted) if (!colorByPath.has(row.path)) colorByPath.set(row.path, row.color);

	const markers: GanttMarker[] = allMarkers
		.map((marker) => ({
			...marker,
			color:
				config.colorMode === 'none'
					? FALLBACK_COLOR
					: config.colorMode === 'row'
						? (colorByPath.get(marker.path) ?? FALLBACK_COLOR)
						: (marker.colorKey && colorMap.get(marker.colorKey)) || FALLBACK_COLOR,
		}))
		.sort((a, b) => a.t - b.t || a.label.localeCompare(b.label, 'zh-Hans-CN'));

	// --- legend + range -------------------------------------------------------
	const legend = [...colorMap.entries()].map(([key, color]) => ({ key, color }));

	let minT = Infinity;
	let maxT = -Infinity;
	for (const row of sorted) {
		minT = Math.min(minT, row.startT);
		maxT = Math.max(maxT, row.endT);
	}
	for (const marker of markers) {
		minT = Math.min(minT, marker.t);
		maxT = Math.max(maxT, marker.t);
	}
	const range = Number.isFinite(minT) && Number.isFinite(maxT) ? { minT, maxT } : null;

	if (config.startProperty && sorted.length === 0) {
		warnings.push(
			'没有可用的时间数据：请在视图设置里指定「开始属性」（例如 note.creatorborn），并确认笔记里有日期值。',
		);
	}
	if (badDates > 0) {
		warnings.push(`有 ${badDates} 个日期值无法解析（支持 1785、1785-06-14、1785年6月14日、1785/6/14、500 BC）。`);
	}
	if (missingStart > 0 && sorted.length > 0) {
		warnings.push(`有 ${missingStart} 条笔记没有「开始属性」的值，已跳过（只画了事件竖线）。`);
	}

	return { rows: sorted, markers, legend, range, warnings, resolved: Boolean(config.startProperty) };
}

function safeValue(entry: EntryLike, property: BasesPropertyId): unknown {
	try {
		return entry.getValue(property);
	} catch {
		return null;
	}
}

function tooltipFor(
	title: string,
	dateLines: string[],
	entry: EntryLike,
	config: GanttConfig,
): string {
	const lines = [title];
	for (const line of dateLines) if (line) lines.push(line);
	if (config.tooltipProperty) {
		const extra = propertyText(entry, config.tooltipProperty);
		if (extra) lines.push(extra);
	}
	lines.push(entry.file.path);
	return lines.join('\n');
}

/** Padded range used by the renderer so end labels are never clipped. */
export function chartRange(data: GanttData, padRatio = 0.02): TimeRange {
	if (!data.range) return { minT: 0, maxT: 1 };
	return padDomain(data.range.minT, data.range.maxT, padRatio);
}
