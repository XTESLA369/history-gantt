/**
 * Standalone preview of the History Gantt renderer.
 *
 * Obsidian adds `createDiv` / `createEl` / `empty` … to every HTMLElement; the
 * renderer leans on them, so the preview polyfills the same helpers and draws
 * the chart with real notes from the vault.
 */

import demo from './demo-data.json';
import { parseOverrides } from '../src/colors.ts';
import { extractGanttData, type EntryLike, type GanttConfig } from '../src/extract.ts';
import { DEFAULT_SETTINGS } from '../src/settings.ts';
import { renderHistoryGantt, type RenderSettings } from '../src/render.ts';

interface DemoData {
	notes: Array<{ path: string; frontmatter: Record<string, unknown> }>;
	images: Record<string, string>;
}

const { notes, images } = demo as DemoData;

// --- Obsidian DOM helpers -----------------------------------------------------

interface ElOptions {
	cls?: string;
	text?: string;
	attr?: Record<string, string>;
	type?: string;
}

function polyfillDom(): void {
	const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
	if (proto.createEl) return;
	proto.addClass = function (this: HTMLElement, ...cls: string[]) {
		cls.forEach((name) => this.classList.add(name));
		return this;
	};
	proto.setText = function (this: HTMLElement, text: string) {
		this.textContent = text;
		return this;
	};
	proto.empty = function (this: HTMLElement) {
		while (this.firstChild) this.removeChild(this.firstChild);
		return this;
	};
	proto.createEl = function (this: HTMLElement, tag: string, opts?: ElOptions | string) {
		const el = document.createElement(tag);
		if (typeof opts === 'string') el.classList.add(opts);
		else if (opts) {
			if (opts.cls) opts.cls.split(/\s+/).filter(Boolean).forEach((name) => el.classList.add(name));
			if (typeof opts.text === 'string') el.textContent = opts.text;
			for (const [key, value] of Object.entries(opts.attr ?? {})) el.setAttribute(key, value);
		}
		this.appendChild(el);
		return el;
	};
	proto.createDiv = function (this: HTMLElement, opts?: ElOptions) {
		return (this as unknown as { createEl: (t: string, o?: ElOptions) => HTMLElement }).createEl('div', opts);
	};
	proto.createSpan = function (this: HTMLElement, opts?: ElOptions) {
		return (this as unknown as { createEl: (t: string, o?: ElOptions) => HTMLElement }).createEl('span', opts);
	};
}

// --- demo entries -------------------------------------------------------------

function value(payload: unknown) {
	return {
		data: payload,
		toString: () => (payload === null || payload === undefined ? 'null' : String(payload)),
	};
}

function entry(note: { path: string; frontmatter: Record<string, unknown> }): EntryLike {
	const basename = note.path.replace(/\.md$/, '');
	return {
		file: { path: note.path, basename, name: note.path, extension: 'md' },
		getValue: (propertyId) => {
			if (propertyId === 'file.name') return value(note.path);
			if (propertyId === 'file.basename') return value(basename);
			if (propertyId === 'file.path') return value(note.path);
			if (!propertyId.startsWith('note.')) return null;
			const key = propertyId.slice('note.'.length);
			return key in note.frontmatter ? value(note.frontmatter[key]) : null;
		},
	};
}

const CONFIG: GanttConfig = {
	startProperty: 'note.creatorborn',
	endProperty: 'note.creatordeath',
	markerProperty: 'note.publishdate',
	labelProperty: 'note.creatorname',
	labelTemplate: '',
	markerLabelProperty: 'file.basename',
	markerLabelTemplate: '',
	colorProperty: 'note.creationtype',
	colorMode: 'property',
	imageProperty: 'note.image',
	tooltipProperty: 'note.introduction',
	sort: 'start',
};

const BASE_SETTINGS: RenderSettings = {
	title: '电学人物时间线',
	showLegend: true,
	showMarkerLines: true,
	markerLanes: 3,
	markerRotation: 90,
	labelPosition: 'inside',
	thumbSize: 24,
	rowHeight: 28,
	fontSize: 12,
};

function resolveImage(linkText: string): string | null {
	return linkText in images ? linkText : null;
}

function resolveImageUrl(path: string): string | null {
	const absolute = images[path];
	return absolute ? `file://${encodeURI(absolute)}` : null;
}

function draw(title: string, overrides: Partial<RenderSettings>): void {
	const host = document.createElement('section');
	host.className = 'preview-case';
	const heading = document.createElement('h2');
	heading.textContent = title;
	host.appendChild(heading);

	const mount = document.createElement('div');
	mount.className = 'preview-mount';
	host.appendChild(mount);
	document.body.appendChild(host);

	renderHistoryGantt(mount, {
		data: extractGanttData({
			config: CONFIG,
			groups: [{ label: null, entries: notes.map(entry) }],
			overrides: parseOverrides(DEFAULT_SETTINGS.colorOverrides),
			resolveImage,
		}),
		settings: { ...BASE_SETTINGS, ...overrides },
		availablePx: mount.clientWidth || 1100,
		resolveImageUrl,
		onOpenFile: () => undefined,
		onHoverFile: () => undefined,
	});
}

polyfillDom();

const CASES: Array<[string, string, Partial<RenderSettings>]> = [
	['A', 'A · 竖排事件标签（默认，3 层）', { title: '电学人物时间线' }],
	['B', 'B · 水平事件标签（3 层，放不下的折叠）', { title: '水平标签', markerRotation: 0, markerLanes: 3 }],
	['C', 'C · 斜向上 45° 事件标签', { title: '斜向标签', markerRotation: -45, markerLanes: 2 }],
	['D', 'D · 左侧文字列 + 无缩略图', { title: '左侧标签列', labelPosition: 'left', thumbSize: 0 }],
	['E', 'E · 大号缩略图 + 宽松行高', { title: '大缩略图', thumbSize: 32, rowHeight: 34 }],
];

// `#B` renders a single case, which makes screenshotting / comparing easy.
const wanted = location.hash.replace('#', '').toUpperCase();
for (const [key, label, overrides] of CASES) {
	if (wanted && wanted !== key) continue;
	draw(label, overrides);
}
