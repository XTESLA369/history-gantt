/**
 * End-to-end render smoke test: builds the real DOM tree through a fake element
 * implementation and checks the things the user actually complained about
 * (labels, colours, portrait thumbnails, stacked event labels).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { extractGanttData, type EntryLike, type GanttConfig } from '../src/extract.ts';
import { renderHistoryGantt, type RenderSettings } from '../src/render.ts';

// --- fake DOM -----------------------------------------------------------------

class FakeEl {
	readonly tag: string;
	readonly children: FakeEl[] = [];
	readonly classes = new Set<string>();
	readonly attrs: Record<string, string> = {};
	readonly listeners: Record<string, Array<(event: unknown) => void>> = {};
	readonly style: Record<string, string> = {};
	textContent = '';
	/** Set directly (`img.src = …`) by the renderer. */
	src = '';
	parent: FakeEl | null = null;
	scrollLeft = 0;

	getBoundingClientRect(): { left: number; top: number; width: number; height: number; right: number; bottom: number } {
		return { left: 0, top: 0, width: 1100, height: 600, right: 1100, bottom: 600 };
	}

	constructor(tag: string) {
		this.tag = tag;
	}

	get classList() {
		return {
			add: (...cls: string[]) => cls.forEach((cls) => this.classes.add(cls)),
			remove: (...cls: string[]) => cls.forEach((cls) => this.classes.delete(cls)),
			contains: (cls: string) => this.classes.has(cls),
			toggle: (cls: string, force?: boolean) => {
				const on = force === undefined ? !this.classes.has(cls) : force;
				if (on) this.classes.add(cls);
				else this.classes.delete(cls);
				return on;
			},
		};
	}

	addClass(...cls: string[]): void {
		cls.forEach((name) => this.classes.add(name));
	}

	setText(text: string): this {
		this.textContent = text;
		return this;
	}

	setAttribute(key: string, value: string): void {
		this.attrs[key] = String(value);
	}

	getAttribute(key: string): string | null {
		return this.attrs[key] ?? null;
	}

	/** Only the `[data-hg-path]` form is needed by the focus mode. */
	closest(selector: string): FakeEl | null {
		if (selector !== '[data-hg-path]') return null;
		let node: FakeEl | null = this;
		while (node) {
			if ('data-hg-path' in node.attrs) return node;
			node = node.parent;
		}
		return null;
	}

	querySelectorAll(selector: string): FakeEl[] {
		const attribute = /^\[data-hg-path="(.*)"\]$/.exec(selector);
		if (attribute) {
			const wanted = attribute[1]!.replace(/\\(.)/g, '$1');
			return this.findAllDeep((el) => el.attrs['data-hg-path'] === wanted);
		}
		if (selector.startsWith('.')) {
			const cls = selector.slice(1);
			return this.findAllDeep((el) => el.classes.has(cls));
		}
		return [];
	}

	findAllDeep(predicate: (el: FakeEl) => boolean): FakeEl[] {
		const found: FakeEl[] = [];
		const walk = (node: FakeEl): void => {
			for (const child of node.children) {
				if (predicate(child)) found.push(child);
				walk(child);
			}
		};
		walk(this);
		return found;
	}

	addEventListener(type: string, callback: (event: unknown) => void): void {
		(this.listeners[type] ??= []).push(callback);
	}

	empty(): void {
		this.children.length = 0;
		this.textContent = '';
	}

	createEl(
		tag: string,
		opts?: string | { cls?: string; text?: string; attr?: Record<string, string> },
	): FakeEl {
		const child = new FakeEl(tag);
		if (typeof opts === 'string') child.classes.add(opts);
		else if (opts) {
			if (opts.cls) opts.cls.split(/\s+/).filter(Boolean).forEach((cls) => child.classes.add(cls));
			if (typeof opts.text === 'string') child.textContent = opts.text;
		}
		child.parent = this;
		this.children.push(child);
		return child;
	}

	createDiv(opts?: { cls?: string; text?: string }): FakeEl {
		return this.createEl('div', opts);
	}

	createSpan(opts?: { cls?: string; text?: string }): FakeEl {
		return this.createEl('span', opts);
	}

	/** Test helper: every descendant carrying `cls`. */
	findAll(cls: string): FakeEl[] {
		const found: FakeEl[] = [];
		const walk = (node: FakeEl): void => {
			for (const child of node.children) {
				if (child.classes.has(cls)) found.push(child);
				walk(child);
			}
		};
		walk(this);
		return found;
	}

	find(cls: string): FakeEl | undefined {
		return this.findAll(cls)[0];
	}
}

// --- fixtures -----------------------------------------------------------------

function value(payload: unknown) {
	return {
		data: payload,
		toString: () => {
			if (payload === null || payload === undefined) return 'null';
			if (payload instanceof Date) {
				const month = String(payload.getMonth() + 1).padStart(2, '0');
				const day = String(payload.getDate()).padStart(2, '0');
				return `${payload.getFullYear()}-${month}-${day}`;
			}
			return String(payload);
		},
	};
}

function entry(path: string, frontmatter: Record<string, unknown>): EntryLike {
	const basename = path.split('/').pop()!.replace(/\.md$/, '');
	return {
		file: { path, basename, name: `${basename}.md`, extension: 'md' },
		getValue: (propertyId) => {
			if (propertyId === 'file.basename') return value(basename);
			if (!propertyId.startsWith('note.')) return null;
			const key = propertyId.slice('note.'.length);
			return key in frontmatter ? value(frontmatter[key]) : null;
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

const SETTINGS: RenderSettings = {
	title: '电学人物时间线',
	showLegend: true,
	showMarkerLines: true,
	markerLanes: 3,
	markerRotation: 90,
	focusOnHover: true,
	zoom: 1,
	labelPosition: 'inside',
	thumbPlacement: 'gutter',
	thumbSize: 24,
	rowHeight: 28,
	fontSize: 12,
};

const NOTES: EntryLike[] = [
	entry('电学人物/富兰克林风筝.md', {
		image: '[[franklin.png]]',
		publishdate: '1752',
		creationtype: ['实验发现'],
		creatorborn: new Date(1706, 0, 17),
		creatordeath: new Date(1790, 3, 17),
		creatorname: '富兰克林',
	}),
	entry('电学人物/库仑定律.md', {
		image: '[[coulomb.png]]',
		publishdate: '1785',
		creationtype: ['公式定义'],
		creatorborn: new Date(1736, 5, 14),
		creatordeath: new Date(1806, 7, 23),
		creatorname: '库仑',
	}),
	entry('电学人物/高斯.md', {
		publishdate: '1801',
		creatorborn: new Date(1800, 0, 1),
		creatordeath: new Date(1840, 0, 1),
		creatorname: '高斯',
	}),
];

function render(
	entries: EntryLike[],
	settings: Partial<RenderSettings> = {},
	config: Partial<GanttConfig> = {},
): FakeEl {
	const container = new FakeEl('div');
	const data = extractGanttData({
		config: { ...CONFIG, ...config },
		groups: [{ label: null, entries }],
		resolveImage: (linkText) => `pics/${linkText}`,
	});
	renderHistoryGantt(container as unknown as HTMLElement, {
		data,
		settings: { ...SETTINGS, ...settings },
		availablePx: 900,
		resolveImageUrl: (path) => `app://local/${path}`,
		onOpenFile: () => undefined,
		onHoverFile: () => undefined,
	});
	return container;
}

// --- tests --------------------------------------------------------------------

test('the chart draws one bar per note, labelled from frontmatter', () => {
	const root = render(NOTES);
	const bars = root.findAll('hg-bar');
	assert.equal(bars.length, 3);

	const labels = root.findAll('hg-bar__label').map((el) => el.textContent);
	assert.deepEqual(labels, ['富兰克林', '库仑', '高斯']);
	assert.ok(
		labels.every((label) => !label.includes('.md')),
		'the file name must not leak into the bar label',
	);

	// Each bar sits at a different x and gets its own colour.
	const lefts = bars.map((bar) => Number.parseFloat(bar.style.left ?? '0'));
	assert.ok(lefts.every((value) => Number.isFinite(value)));
	assert.equal(new Set(bars.map((bar) => bar.style.background)).size >= 2, true);
});

test('portrait thumbnails are rendered from the image property', () => {
	const root = render(NOTES);
	const thumbs = root.findAll('hg-thumb').filter((el) => el.tag === 'img');
	assert.equal(thumbs.length, 2, 'only the notes that have a portrait get an <img>');
	assert.deepEqual(
		thumbs.map((img) => img.src),
		['app://local/pics/franklin.png', 'app://local/pics/coulomb.png'],
	);
	assert.deepEqual(
		thumbs.map((img) => img.style.width),
		['24px', '24px'],
	);

	const placeholders = root.findAll('hg-thumb--empty');
	assert.equal(placeholders.length, 1, 'the note without a portrait falls back to a dot');
	assert.equal(placeholders[0]!.textContent, '高', 'the fallback shows the first glyph of the label');
});

test('event markers get vertical lines, dots and stacked labels', () => {
	const root = render(NOTES);
	assert.equal(root.findAll('hg-markerline').length, 3);
	assert.equal(root.findAll('hg-marker-dot').length, 3);

	const labels = root.findAll('hg-marker-label');
	assert.equal(labels.length, 3);
	assert.deepEqual(
		labels.map((label) => label.textContent).sort(),
		['库仑定律', '富兰克林风筝', '高斯'].sort(),
	);
	assert.ok(labels.every((label) => label.classes.has('is-vertical')), 'vertical writing mode is applied');
});

test('dense events drop labels instead of drawing them on top of each other', () => {
	const dense = Array.from({ length: 8 }, (_, index) =>
		entry(`dense/事件${index}.md`, {
			// Eight events inside two years — the worst case the old chart rendered
			// as one unreadable smear.
			publishdate: index < 4 ? '1800' : '1801',
			creatorborn: new Date(1800, 0, 1),
			creatordeath: new Date(1810, 0, 1),
			creatorname: '人物',
		}),
	);
	const root = render(dense, { markerLanes: 1 });
	const labels = root.findAll('hg-marker-label');
	const hints = root.findAll('history-gantt__hint').map((el) => el.textContent);

	assert.ok(labels.length < 8, 'not every label fits on a single lane');
	assert.equal(root.findAll('hg-marker-dot').length, 8, 'every event still gets its dot');
	assert.ok(hints.some((hint) => hint.includes('折叠')), 'the folded events are reported');
});

test('portraits can live inside the bar instead of a separate column', () => {
	const root = render(NOTES, { thumbPlacement: 'bar' });
	assert.equal(root.find('history-gantt__gutter'), undefined, 'the left column disappears');

	const bars = root.findAll('hg-bar');
	assert.equal(bars.length, 3);

	const withPortrait = bars.filter((bar) =>
		bar.children.some((child) => child.tag === 'img' && child.classes.has('hg-thumb')),
	);
	assert.equal(withPortrait.length, 2, 'the two notes with a portrait carry it inside the bar');

	const franklin = bars[0]!;
	const order = franklin.children.map((child) => [...child.classes].join(' '));
	assert.ok(order[0]!.includes('hg-thumb'), 'the portrait is the first chip in the bar');
	assert.ok(order[1]!.includes('hg-bar__label'), 'and the label follows it');
	assert.equal(franklin.findAll('hg-bar__label')[0]!.textContent, '富兰克林');

	assert.equal(root.findAll('hg-thumb--empty').length, 1, 'the note without a portrait gets a dot');
});

test('a bar too short for its portrait places it just before the bar', () => {
	const mixed = [
		entry('x/长条.md', {
			creatorborn: new Date(1700, 0, 1),
			creatordeath: new Date(1900, 0, 1),
			creatorname: '长条',
		}),
		entry('x/短条.md', {
			image: '[[short.png]]',
			creatorborn: new Date(1800, 0, 1),
			creatordeath: new Date(1800, 5, 1),
			creatorname: '短条',
		}),
	];
	const root = render(mixed, { thumbPlacement: 'bar' });
	const slots = root.findAll('hg-avatar-slot');
	assert.equal(slots.length, 1, 'only the short bar pushes its portrait out');
	assert.ok(slots[0]!.children.some((child) => child.classes.has('hg-thumb')));
	// The label follows the bar on the outside, as before.
	assert.equal(root.findAll('hg-bar__label--outside')[0]!.textContent, '短条');
});

test('the left column can be a custom property instead of the portrait', () => {
	const withoutColumn = render(NOTES, { thumbPlacement: 'none' });
	assert.equal(withoutColumn.find('history-gantt__gutter'), undefined);

	const byProperty = render(NOTES, { thumbPlacement: 'none' }, { leftColumnProperty: 'note.publishdate' });
	assert.deepEqual(
		byProperty.findAll('hg-rowlabel').map((el) => el.textContent),
		['1752', '1785', '1801'],
	);
	assert.equal(byProperty.findAll('hg-thumb').length, 0);

	const byTemplate = render(
		NOTES,
		{ thumbPlacement: 'gutter' },
		{ leftColumnTemplate: '{creatorname} · {publishdate}' },
	);
	const cells = byTemplate.findAll('hg-gutter-cell');
	assert.equal(cells.length, 3);
	assert.ok(cells[0]!.children.some((child) => child.classes.has('hg-thumb')), 'portrait first');
	assert.equal(cells[0]!.findAll('hg-rowlabel')[0]!.textContent, '富兰克林 · 1752');
});

test('the legend, grid and axis are drawn', () => {
	const root = render(NOTES);
	assert.equal(root.find('history-gantt__title')?.textContent, '电学人物时间线');
	assert.equal(root.findAll('hg-legend-item').length, 2);
	assert.ok(root.findAll('hg-gridline').length > 3);
	const ticks = root.findAll('hg-tick__label').map((tick) => tick.textContent);
	assert.ok(ticks.length >= 3);
	assert.ok(ticks.every((tick) => /^\d{4}$/.test(tick)));
});

test('left label column and thumbnails do not break the layout', () => {
	const root = render(NOTES, { labelPosition: 'left', thumbSize: 0 });
	assert.equal(root.findAll('hg-bar__label').length, 0, 'labels move out of the bars');
	assert.equal(root.findAll('hg-rowlabel').length, 3);
	assert.equal(root.find('history-gantt__gutter') !== undefined, true);
});

test('an empty base explains itself instead of rendering nothing', () => {
	const root = render([]);
	assert.ok(root.find('history-gantt__empty'));
	assert.ok(root.findAll('history-gantt__warning').length >= 1);
});

test('hovering an entry greys out everything else', () => {
	const container = render(NOTES);
	const chart = container.findAll('history-gantt')[0]!;
	const bars = chart.findAll('hg-bar');
	assert.equal(bars[1]!.attrs['data-hg-path'], '电学人物/库仑定律.md');

	// The bar, its portrait slot, its marker line, dot and label all share the path.
	const coulomb = chart.querySelectorAll('[data-hg-path="电学人物/库仑定律.md"]');
	assert.ok(coulomb.length >= 3, `expected bar + marker elements, got ${coulomb.length}`);

	for (const listener of chart.listeners.mouseover ?? []) listener({ target: bars[1]! });
	assert.equal(chart.classes.has('is-focusing'), true);
	assert.ok(coulomb.every((el) => el.classes.has('is-focused')), 'the hovered note stays in colour');

	const dimmed = bars.filter((bar) => !bar.classes.has('is-focused'));
	assert.equal(dimmed.length, 2, 'the other bars are left un-focused (and so get dimmed by CSS)');
	assert.deepEqual(
		chart.querySelectorAll('.is-focused').map((el) => el.attrs['data-hg-path']),
		coulomb.map((el) => el.attrs['data-hg-path']),
	);

	for (const listener of chart.listeners.mouseleave ?? []) listener({});
	assert.equal(chart.classes.has('is-focusing'), false);
	assert.equal(chart.querySelectorAll('.is-focused').length, 0);
});

test('focus mode leaves the rest of the chart alone when switched off', () => {
	const container = render(NOTES, { focusOnHover: false });
	const chart = container.findAll('history-gantt')[0]!;
	assert.equal((chart.listeners.mouseover ?? []).length, 0, 'no focus listener is attached');
	assert.equal((chart.listeners.mouseleave ?? []).length, 0);
});

test('the zoom buttons report a new horizontal zoom', () => {
	const zoomed: number[] = [];
	const container = new FakeEl('div');
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: NOTES }],
		resolveImage: (linkText) => `pics/${linkText}`,
	});
	renderHistoryGantt(container as unknown as HTMLElement, {
		data,
		settings: { ...SETTINGS, zoom: 2 },
		availablePx: 900,
		resolveImageUrl: (path) => `app://local/${path}`,
		onOpenFile: () => undefined,
		onHoverFile: () => undefined,
		onZoomChange: (zoom) => zoomed.push(zoom),
	});

	assert.equal(container.findAll('hg-zoom__value')[0]!.textContent, '200%');

	const click = (label: string): void => {
		const button = container.findAll('hg-zoom__btn').find((el) => el.textContent === label);
		assert.ok(button, `missing button ${label}`);
		for (const listener of button!.listeners.click ?? []) {
			listener({ preventDefault: () => undefined, stopPropagation: () => undefined });
		}
	};

	click('＋');
	click('−');
	click('适应宽度');
	assert.deepEqual(zoomed, [2.5, 1.6, 1]);
});

test('Shift + Ctrl/⌘ + wheel zooms horizontally, plain Shift + wheel scrolls', () => {
	const zoomed: Array<{ zoom: number; anchor?: { t: number; viewOffset: number } }> = [];
	const container = new FakeEl('div');
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: NOTES }],
		resolveImage: (linkText) => `pics/${linkText}`,
	});
	renderHistoryGantt(container as unknown as HTMLElement, {
		data,
		settings: { ...SETTINGS, zoom: 1 },
		availablePx: 900,
		resolveImageUrl: (path) => `app://local/${path}`,
		onOpenFile: () => undefined,
		onHoverFile: () => undefined,
		onZoomChange: (zoom, anchor) => zoomed.push({ zoom, anchor }),
	});

	const chart = container.findAll('history-gantt')[0]!;
	const wheel = chart.listeners.wheel?.[0];
	assert.ok(wheel, 'a wheel listener is attached');

	const fire = (event: Record<string, unknown>): { prevented: boolean } => {
		const flags = { prevented: false, stopped: false };
		wheel!({
			deltaY: -100,
			clientX: 400,
			ctrlKey: false,
			metaKey: false,
			shiftKey: false,
			altKey: false,
			preventDefault: () => {
				flags.prevented = true;
			},
			stopPropagation: () => {
				flags.stopped = true;
			},
			...event,
		});
		return { prevented: flags.prevented };
	};

	// Horizontal scrolling keeps working: we must not swallow it.
	assert.equal(fire({ shiftKey: true }).prevented, false);
	assert.equal(fire({ metaKey: true }).prevented, false, '⌘+wheel stays the app zoom');
	assert.equal(zoomed.length, 0);

	// Zoom in with ⌘/Ctrl + Shift, out with Alt + Shift.
	assert.equal(fire({ ctrlKey: true, shiftKey: true }).prevented, true);
	assert.equal(zoomed.length, 1);
	assert.ok(zoomed[0]!.zoom > 1.2 && zoomed[0]!.zoom < 1.5, `zoom in, got ${zoomed[0]!.zoom}`);
	assert.ok(zoomed[0]!.anchor, 'the pointer position is remembered');
	assert.ok(zoomed[0]!.anchor!.t > 1700 && zoomed[0]!.anchor!.t < 1900);

	fire({ altKey: true, shiftKey: true, deltaY: 100 });
	assert.equal(zoomed.length, 2);
	assert.ok(zoomed[1]!.zoom < 1, 'wheel down zooms out');
});

test('the controller lets commands zoom without the mouse', () => {
	const zoomed: number[] = [];
	const container = new FakeEl('div');
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: NOTES }],
		resolveImage: (linkText) => `pics/${linkText}`,
	});
	const controller = renderHistoryGantt(container as unknown as HTMLElement, {
		data,
		settings: { ...SETTINGS, zoom: 2 },
		availablePx: 900,
		resolveImageUrl: (path) => `app://local/${path}`,
		onOpenFile: () => undefined,
		onHoverFile: () => undefined,
		onZoomChange: (zoom) => zoomed.push(zoom),
	});

	controller.zoomBy(1);
	controller.zoomBy(-1);
	controller.zoomFit();
	assert.deepEqual(zoomed, [2.5, 1.6, 1]);
});

test('a zoom keeps the year under the pointer instead of jumping to the left edge', () => {
	const container = render(NOTES, { zoom: 3 }, {});
	// Rendering with an anchor restores the scroll offset.
	const scroll = container.findAll('history-gantt__scroll')[0]!;
	assert.equal(scroll.scrollLeft, 0, 'without an anchor nothing is scrolled');

	const second = new FakeEl('div');
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: NOTES }],
		resolveImage: (linkText) => `pics/${linkText}`,
	});
	renderHistoryGantt(second as unknown as HTMLElement, {
		data,
		settings: { ...SETTINGS, zoom: 3 },
		availablePx: 900,
		resolveImageUrl: (path) => `app://local/${path}`,
		onOpenFile: () => undefined,
		onHoverFile: () => undefined,
		onZoomChange: () => undefined,
		zoomAnchor: { t: 1785, viewOffset: 200 },
	});
	const scrolled = second.findAll('history-gantt__scroll')[0]!;
	assert.ok(scrolled.scrollLeft > 0, 'the chart scrolls so 1785 stays under the pointer');
});

test('zoom widens the canvas so the timeline scrolls instead of cramping', () => {
	const widthAt = (zoom: number): number => {
		const container = render(NOTES, { zoom });
		const canvas = container.findAll('history-gantt__canvas')[0]!;
		return Number.parseFloat(canvas.style.width ?? '0');
	};
	const fit = widthAt(1);
	assert.ok(widthAt(3) > fit * 2.5, 'three times the zoom needs a much wider canvas');
});

test('no zoom controls when the view is rendered read-only', () => {
	const container = render(NOTES);
	assert.equal(container.findAll('hg-zoom__btn').length, 0);
});

test('clicking a bar opens the note and hovering previews it', () => {
	const opened: Array<{ path: string; newTab: boolean }> = [];
	const hovered: string[] = [];
	const container = new FakeEl('div');
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: NOTES }],
		resolveImage: (linkText) => `pics/${linkText}`,
	});
	renderHistoryGantt(container as unknown as HTMLElement, {
		data,
		settings: SETTINGS,
		availablePx: 900,
		resolveImageUrl: (path) => `app://local/${path}`,
		onOpenFile: (path, newTab) => opened.push({ path, newTab }),
		onHoverFile: (_event, target) => hovered.push((target as unknown as FakeEl).attrs['data-href'] ?? ''),
	});

	const bar = container.findAll('hg-bar')[1]!;
	for (const listener of bar.listeners.click ?? []) {
		listener({ preventDefault: () => undefined, stopPropagation: () => undefined, ctrlKey: false, metaKey: false });
	}
	assert.deepEqual(opened, [{ path: '电学人物/库仑定律.md', newTab: false }]);

	for (const listener of bar.listeners.mouseover ?? []) listener({});
	assert.deepEqual(hovered, ['电学人物/库仑定律.md']);
});
