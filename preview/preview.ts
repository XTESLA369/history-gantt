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
	const name = note.path.split('/').pop() ?? note.path;
	const basename = name.replace(/\.md$/, '');
	return {
		file: { path: note.path, basename, name, extension: 'md' },
		getValue: (propertyId) => {
			if (propertyId === 'file.name') return value(name);
			if (propertyId === 'file.basename') return value(basename);
			if (propertyId === 'file.path') return value(note.path);
			// Mirrors the `creatorage` formula in the vault's own Base file.
			if (propertyId === 'formula.creatorage') {
				const born = Date.parse(String(note.frontmatter.creatorborn ?? ''));
				const death = Date.parse(String(note.frontmatter.creatordeath ?? ''));
				if (!Number.isFinite(born) || !Number.isFinite(death)) return null;
				return value(Math.floor((death - born) / 31557600000));
			}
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
	leftColumnProperty: null,
	leftColumnTemplate: '',
	sort: 'start',
};

const BASE_SETTINGS: RenderSettings = {
	title: '电学人物时间线',
	showLegend: true,
	showMarkerLines: true,
	markerLanes: 3,
	markerRotation: 90,
	focusOnHover: true,
	zoom: 1,
	labelPosition: 'inside',
	thumbPlacement: 'bar',
	thumbSize: 24,
	rowHeight: 28,
	fontSize: 12,
};

function resolveImage(linkText: string): string | null {
	return linkText in images ? linkText : null;
}

function resolveImageUrl(path: string): string | null {
	const absolute = images[path];
	if (!absolute) return null;
	// The built-in demo ships SVG `data:` URIs; vault images are local files.
	return absolute.startsWith('data:') ? absolute : `file://${encodeURI(absolute)}`;
}

function draw(
	title: string,
	overrides: Partial<RenderSettings>,
	configOverrides: Partial<GanttConfig> = {},
): HTMLElement {
	const host = document.createElement('section');
	host.className = 'preview-case';
	const heading = document.createElement('h2');
	heading.textContent = title;
	host.appendChild(heading);

	const mount = document.createElement('div');
	mount.className = 'preview-mount';
	host.appendChild(mount);
	document.body.appendChild(host);

	const availablePx = mount.clientWidth || 1100;

	// Repainting into the same mount keeps the zoom buttons working here too.
	const paint = (zoom: number): void => {
		renderHistoryGantt(mount, {
			data: extractGanttData({
				config: { ...CONFIG, ...configOverrides },
				groups: [{ label: null, entries: notes.map(entry) }],
				overrides: parseOverrides(DEFAULT_SETTINGS.colorOverrides),
				resolveImage,
			}),
			settings: { ...BASE_SETTINGS, ...overrides, zoom },
			availablePx,
			resolveImageUrl,
			onOpenFile: () => undefined,
			onHoverFile: () => undefined,
			onZoomChange: (next) => paint(next),
		});
	};

	paint(overrides.zoom ?? BASE_SETTINGS.zoom);
	return mount;
}

polyfillDom();

const CASES: Array<[string, string, Partial<RenderSettings>, Partial<GanttConfig>?]> = [
	['A', 'A · 头像在条形最左端 + 竖排事件标签（默认）', { title: '电学人物时间线' }],
	['B', 'B · 头像在左侧列', { title: '头像在左侧列', thumbPlacement: 'gutter' }],
	[
		'C',
		'C · 头像在条形内 + 左侧列显示 frontmatter 属性',
		{ title: '左侧列显示属性' },
		{ leftColumnTemplate: '{creatorname} · {publishdate}' },
	],
	[
		'D',
		'D · 左侧列显示生卒年（无头像）',
		{ title: '左侧列显示生卒年', thumbPlacement: 'none' },
		{ leftColumnTemplate: '{creatorborn} → {creatordeath}' },
	],
	['E', 'E · 水平事件标签（层数 3，放不下的折叠）', { title: '水平标签', markerRotation: 0, markerLanes: 3 }],
	['F', 'F · 斜向上 45° 事件标签', { title: '斜向标签', markerRotation: -45, markerLanes: 2 }],
	[
		'G',
		'G · 大号缩略图塞进条形（32px，行高 40）',
		{ title: '大号条形缩略图', thumbSize: 32, rowHeight: 40, markerLanes: 2 },
	],
	['H', 'H · 不显示头像，只用属性色块', { title: '无头像', thumbPlacement: 'none' }],
	[
		'J',
		'J · 每行一个颜色 + 左侧列显示 formula.creatorage（享年）',
		{ title: '每行一个颜色' },
		{ colorMode: 'row', leftColumnProperty: 'formula.creatorage' },
	],
	[
		'K',
		'K · 横向缩放 300%（时间轴横向舒展，标签只需更少的层，可横向滚动）',
		{ title: '横向缩放 300%', zoom: 3 },
	],
	[
		'L',
		'L · 缩放 300% + 水平标签（密集时间线摊开后的样子）',
		{ title: '缩放 300% + 水平标签', zoom: 3, markerRotation: 0, markerLanes: 2 },
	],
];

// `#B` renders a single case, which makes screenshotting / comparing easy.
const wanted = location.hash.replace('#', '').toUpperCase();
for (const [key, label, overrides, configOverrides] of CASES) {
	if (wanted && wanted !== key) continue;
	draw(label, overrides, configOverrides ?? {});
}

// Case I cannot be triggered by a real pointer in a screenshot, so it fakes the
// hover event the focus mode listens to.
if (!wanted || wanted === 'I') {
	const mount = draw('I · 悬停聚焦：悬浮「安培」时其他条目灰显', { title: '悬停聚焦' });
	const bars = mount.querySelectorAll<HTMLElement>('.hg-bar');
	bars[3]?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
}
