/**
 * The DOM renderer.
 *
 * Everything is absolutely positioned inside one "plot" box: row bands, year
 * grid, event markers, bars, axis and marker labels. Rows are laid out by hand
 * so that a portrait thumbnail column, a left-hand label column and the timeline
 * all line up without fighting CSS grid.
 */

import { withAlpha } from './colors.ts';
import { buildTicks, padDomain } from './dates.ts';
import type { GanttData, GanttRow } from './extract.ts';
import { computeScale, estimateTextWidth, layoutMarkers, type Scale } from './layout.ts';

export interface RenderSettings {
	title: string;
	showLegend: boolean;
	showMarkerLines: boolean;
	/** How many label lanes the event markers may use (0 = dots only). */
	markerLanes: number;
	/** Label rotation in degrees: 0 = horizontal, 45 = slanted, 90 = vertical. */
	markerRotation: number;
	/** Hovering an event or bar greys out everything else. */
	focusOnHover: boolean;
	/** Horizontal zoom: 1 fits the width, larger values stretch the timeline. */
	zoom: number;
	labelPosition: 'inside' | 'right' | 'left';
	/** Where the portrait goes: inside the bar, in the left column, or nowhere. */
	thumbPlacement: 'bar' | 'gutter' | 'none';
	/** Portrait thumbnail size in px. */
	thumbSize: number;
	rowHeight: number;
	fontSize: number;
}

/** A point on the timeline to keep still while zooming. */
export interface ZoomAnchor {
	/** Decimal year under the pointer (or the viewport centre). */
	t: number;
	/** Where that year should appear, in px from the left edge of the viewport. */
	viewOffset: number;
}

/** Handed back by {@link renderHistoryGantt} so commands can zoom too. */
export interface GanttController {
	/** Zoom one step in / out, keeping the viewport centre still. */
	zoomBy: (direction: 1 | -1) => void;
	zoomTo: (zoom: number) => void;
	/** Back to "fit the width". */
	zoomFit: () => void;
}

export interface RenderInput {
	data: GanttData;
	settings: RenderSettings;
	/** Width available for the whole view (thumbnails included). */
	availablePx: number;
	resolveImageUrl: (path: string) => string | null;
	onOpenFile: (path: string, newTab: boolean) => void;
	onHoverFile: (event: MouseEvent, target: HTMLElement, path: string) => void;
	/** Provided by the view so the zoom buttons / wheel can persist the value. */
	onZoomChange?: (zoom: number, anchor?: ZoomAnchor) => void;
	/** Restores the scroll position after a zoom, so the chart does not jump. */
	zoomAnchor?: ZoomAnchor;
}

const AXIS_HEIGHT = 26;
const GROUP_HEIGHT = 22;
const MIN_BAR_WIDTH = 6;
/** Left + right padding of `.history-gantt` in styles.css. */
const ROOT_PADDING_X = 20;

type Slot =
	| { kind: 'group'; label: string; top: number }
	| { kind: 'row'; row: GanttRow; top: number };

export function renderHistoryGantt(container: HTMLElement, input: RenderInput): GanttController {
	const { data, settings } = input;
	const noop: GanttController = {
		zoomBy: () => undefined,
		zoomTo: () => undefined,
		zoomFit: () => undefined,
	};
	container.empty();
	const root = container.createDiv({ cls: 'history-gantt' });

	// Filled in below (it needs the scale and the scroll box); the header only
	// reads it when a button is clicked.
	let controller: GanttController = noop;

	const hasTitle = settings.title.trim().length > 0;
	if (hasTitle || input.onZoomChange) {
		const head = root.createDiv({ cls: 'history-gantt__head' });
		if (hasTitle) head.createDiv({ cls: 'history-gantt__title', text: settings.title.trim() });
		if (input.onZoomChange) renderZoomControls(head, settings.zoom, () => controller);
	}

	if (data.rows.length === 0 && data.markers.length === 0) {
		const empty = root.createDiv({ cls: 'history-gantt__empty' });
		empty.createDiv({
			text: data.resolved
				? '这个 Base 里没有可以画进时间轴的数据。'
				: '先在视图设置里指定「开始属性」（例如 note.creatorborn）。',
		});
		for (const warning of data.warnings) {
			empty.createDiv({ cls: 'history-gantt__warning', text: `· ${warning}` });
		}
		return noop;
	}

	if (settings.showLegend && data.legend.length > 1) {
		const legend = root.createDiv({ cls: 'history-gantt__legend' });
		for (const entry of data.legend) {
			const item = legend.createDiv({ cls: 'hg-legend-item' });
			const swatch = item.createSpan({ cls: 'hg-legend-swatch' });
			swatch.style.background = entry.color;
			item.createSpan({ cls: 'hg-legend-label', text: entry.key });
		}
	}

	const scroll = root.createDiv({ cls: 'history-gantt__scroll' });

	// --- geometry --------------------------------------------------------------
	const rowHeight = settings.rowHeight;
	const inlineAvatar = settings.thumbPlacement === 'bar' && settings.thumbSize > 0;
	const baseBarHeight = Math.max(10, Math.min(24, rowHeight - 8));
	// A portrait inside the bar needs room, otherwise it gets squashed to a dot.
	const barHeight = inlineAvatar
		? Math.max(baseBarHeight, Math.min(settings.thumbSize + 4, rowHeight - 2))
		: baseBarHeight;
	const markerFontSize = Math.max(9, settings.fontSize - 1);
	const halfLine = markerFontSize * 1.25;
	const rotation = settings.markerRotation;
	const rad = Math.abs(rotation) * (Math.PI / 180);
	const cosR = Math.cos(rad);
	const sinR = Math.sin(rad);

	// Room needed around the plot so a label attached to the first / last event
	// never gets clipped (and never widens the scroll area by a whole row).
	let overhangLeft = 26;
	let overhangRight = 26;
	for (const marker of data.markers) {
		const width = estimateTextWidth(marker.label, markerFontSize);
		const footprint = width * cosR + halfLine * sinR;
		if (rotation === 0) {
			overhangLeft = Math.max(overhangLeft, footprint / 2 + 6);
			overhangRight = Math.max(overhangRight, footprint / 2 + 6);
		} else if (rotation < 0) {
			overhangRight = Math.max(overhangRight, footprint + 6);
		} else {
			overhangLeft = Math.max(overhangLeft, halfLine + 6);
			overhangRight = Math.max(overhangRight, footprint + 6);
		}
	}

	const gutterPx = computeGutter(data, settings);
	const range = data.range ? padDomain(data.range.minT, data.range.maxT, 0.02) : { minT: 0, maxT: 1 };
	const available = Math.max(260, input.availablePx - gutterPx - ROOT_PADDING_X);
	const scale: Scale = computeScale(range, {
		availablePx: available,
		padLeftPx: overhangLeft,
		padRightPx: overhangRight,
		minPxPerYear: 1.5,
		zoom: settings.zoom,
	});

	const markerLayout = layoutMarkers(
		data.markers.map((marker) => ({ id: marker.id, t: marker.t, label: marker.label })),
		{
			scale,
			maxLanes: settings.markerLanes,
			rotationDeg: rotation,
			fontSizePx: markerFontSize,
			gapPx: 12,
		},
	);

	const slots = buildSlots(data.rows, rowHeight);
	const bodyHeight = slots.reduce((total, slot) => total + (slot.kind === 'group' ? GROUP_HEIGHT : rowHeight), 0);
	const markerLabelsTop = bodyHeight + AXIS_HEIGHT;
	const totalHeight = markerLabelsTop + markerLayout.height + (markerLayout.height > 0 ? 8 : 0);

	const canvas = scroll.createDiv({ cls: 'history-gantt__canvas' });
	canvas.style.width = `${Math.round(gutterPx + scale.widthPx)}px`;
	canvas.style.height = `${Math.round(totalHeight)}px`;

	// --- gutter (thumbnails / left labels) -------------------------------------
	if (gutterPx > 0) {
		const gutter = canvas.createDiv({ cls: 'history-gantt__gutter' });
		gutter.style.width = `${gutterPx}px`;
		for (const slot of slots) {
			if (slot.kind !== 'row') continue;
			const cell = gutter.createDiv({ cls: 'hg-gutter-cell' });
			cell.style.top = `${slot.top}px`;
			cell.style.height = `${rowHeight}px`;
			renderGutterCell(cell, slot.row, settings, input);
		}
	}

	// --- plot ------------------------------------------------------------------
	const plot = canvas.createDiv({ cls: 'history-gantt__plot' });
	plot.style.left = `${gutterPx}px`;
	plot.style.width = `${scale.widthPx}px`;
	plot.style.height = `${totalHeight}px`;

	const bands = plot.createDiv({ cls: 'hg-layer hg-layer--bands' });
	const grid = plot.createDiv({ cls: 'hg-layer hg-layer--grid' });
	const markerLines = plot.createDiv({ cls: 'hg-layer hg-layer--markerlines' });
	const bars = plot.createDiv({ cls: 'hg-layer hg-layer--bars' });
	grid.style.height = `${bodyHeight}px`;
	markerLines.style.height = `${bodyHeight}px`;

	// row bands: hover highlight + separators
	for (const slot of slots) {
		if (slot.kind !== 'row') continue;
		const band = bands.createDiv({ cls: 'hg-rowband' });
		band.style.top = `${slot.top}px`;
		band.style.height = `${rowHeight}px`;
		bindHover(band, slot.row.path, input);
	}

	// year grid
	const ticks = buildTicks(range.minT, range.maxT, scale.pxPerYear, Math.max(56, settings.fontSize * 4.2));
	for (const tick of ticks) {
		const line = grid.createDiv({ cls: 'hg-gridline' });
		line.style.left = `${scale.x(tick.t)}px`;
		line.classList.toggle('is-major', tick.major);
	}

	// event markers
	if (settings.showMarkerLines) {
		for (const marker of data.markers) {
			const line = markerLines.createDiv({ cls: 'hg-markerline' });
			line.style.left = `${scale.x(marker.t)}px`;
			line.style.borderColor = withAlpha(marker.color, 0.9);
			line.setAttribute('title', marker.tooltip);
			bindOpen(line, marker.path, input);
		}
	}

	// bars
	for (const slot of slots) {
		if (slot.kind !== 'row') continue;
		renderBar(bars, slot.row, slot.top, scale, barHeight, rowHeight, settings, input);
	}

	// group headers
	const groupLabels = plot.createDiv({ cls: 'hg-layer hg-layer--groups' });
	for (const slot of slots) {
		if (slot.kind !== 'group') continue;
		const label = groupLabels.createDiv({ cls: 'hg-group-label', text: slot.label });
		label.style.top = `${slot.top}px`;
		label.style.height = `${GROUP_HEIGHT}px`;
	}

	// --- axis ------------------------------------------------------------------
	const axis = plot.createDiv({ cls: 'hg-axis' });
	axis.style.top = `${bodyHeight}px`;
	axis.style.height = `${AXIS_HEIGHT}px`;
	for (const tick of ticks) {
		const tickEl = axis.createDiv({ cls: 'hg-tick' });
		tickEl.style.left = `${scale.x(tick.t)}px`;
		tickEl.classList.toggle('is-major', tick.major);
		tickEl.createSpan({ cls: 'hg-tick__label', text: tick.label });
	}

	// --- marker dots + labels ---------------------------------------------------
	const markerDots = plot.createDiv({ cls: 'hg-layer hg-layer--dots' });
	for (const placed of markerLayout.markers) {
		const marker = data.markers.find((item) => item.id === placed.id);
		if (!marker) continue;
		const dot = markerDots.createDiv({ cls: 'hg-marker-dot' });
		dot.style.left = `${placed.x}px`;
		dot.style.top = `${bodyHeight + 6}px`;
		dot.style.background = marker.color;
		dot.setAttribute('title', `${marker.label}\n${marker.dateLabel}`);
		bindOpen(dot, marker.path, input);
	}

	if (markerLayout.height > 0) {
		const labels = plot.createDiv({ cls: 'hg-layer hg-layer--markerlabels' });
		labels.style.top = `${markerLabelsTop}px`;
		for (const placed of markerLayout.markers) {
			if (!placed.labelVisible) continue;
			const marker = data.markers.find((item) => item.id === placed.id);
			if (!marker) continue;
			const label = labels.createDiv({ cls: 'hg-marker-label', text: marker.label });
			label.style.left = `${placed.x}px`;
			if (rotation === 0) {
				label.style.top = `${placed.top}px`;
				label.classList.add('is-centred');
			} else if (rotation < 0) {
				// Slanted up-right: the glyphs rise out of the tick.
				label.style.top = `${placed.top + placed.textWidth * sinR}px`;
				label.classList.add('is-slanted');
				label.style.transform = `rotate(${rotation}deg)`;
			} else {
				// Vertical writing mode: CJK stays upright, Latin rotates by itself.
				label.classList.add('is-vertical');
				label.style.top = `${placed.top}px`;
			}
			label.style.color = marker.color;
			label.setAttribute('title', `${marker.label}\n${marker.dateLabel}`);
			bindOpen(label, marker.path, input);
		}
	}

	// --- horizontal zoom -----------------------------------------------------------
	const makeAnchor = (clientX?: number): ZoomAnchor | undefined => {
		if (typeof scroll.getBoundingClientRect !== 'function') return undefined;
		const rect = scroll.getBoundingClientRect();
		const viewOffset = clientX === undefined ? rect.width / 2 : clientX - rect.left;
		const plotX = (scroll.scrollLeft || 0) + viewOffset - gutterPx;
		return { t: scale.minT + (plotX - scale.padLeftPx) / scale.pxPerYear, viewOffset };
	};

	const applyZoom = (zoom: number, anchor?: ZoomAnchor): void => {
		if (!input.onZoomChange) return;
		const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(zoom * 100) / 100));
		if (Math.abs(clamped - settings.zoom) < 0.005) return;
		input.onZoomChange(clamped, anchor);
	};

	controller = {
		zoomBy: (direction) => applyZoom(stepZoom(settings.zoom, direction), makeAnchor()),
		zoomTo: (zoom) => applyZoom(zoom, makeAnchor()),
		zoomFit: () => applyZoom(1, makeAnchor()),
	};

	// After a zoom the same year stays under the pointer instead of the chart
	// jumping back to its left edge.
	if (input.zoomAnchor && typeof scroll.scrollLeft === 'number') {
		const { t, viewOffset } = input.zoomAnchor;
		scroll.scrollLeft = Math.max(0, gutterPx + scale.x(t) - viewOffset);
	}

	if (input.onZoomChange) attachWheelZoom(root, settings.zoom, makeAnchor, applyZoom);

	// --- hover focus --------------------------------------------------------------
	if (settings.focusOnHover) attachFocusMode(root);

	// --- hints -------------------------------------------------------------------
	const hints = [...data.warnings];
	if (markerLayout.overflow.length > 0) {
		const hidden = markerLayout.overflow
			.slice(0, 6)
			.map((id) => data.markers.find((marker) => marker.id === id)?.label ?? '')
			.filter(Boolean);
		hints.push(
			`另有 ${markerLayout.overflow.length} 个事件标签因空间不足已折叠${
				hidden.length > 0 ? `（${hidden.join('、')}${markerLayout.overflow.length > hidden.length ? '…' : ''}）` : ''
			}，把鼠标移到竖线上可以看到完整名称，或调大「事件标签层数」。`,
		);
	}
	if (hints.length > 0) {
		const hintBox = root.createDiv({ cls: 'history-gantt__hints' });
		for (const hint of hints) hintBox.createDiv({ cls: 'history-gantt__hint', text: `· ${hint}` });
	}

	return controller;
}

/**
 * Wheel zoom.
 *
 * `Shift + wheel` already scrolls sideways in Electron and `Ctrl/⌘ + wheel`
 * zooms the whole app, so the horizontal zoom takes both modifiers at once —
 * `Ctrl/⌘ + Shift + wheel` (or `Alt + Shift + wheel` where ⌘ is taken).
 */
function attachWheelZoom(
	root: HTMLElement,
	currentZoom: number,
	makeAnchor: (clientX?: number) => ZoomAnchor | undefined,
	applyZoom: (zoom: number, anchor?: ZoomAnchor) => void,
): void {
	let pending: { zoom: number; anchor?: ZoomAnchor } | null = null;
	let scheduled = false;

	const flush = (): void => {
		scheduled = false;
		if (!pending) return;
		const { zoom, anchor } = pending;
		pending = null;
		applyZoom(zoom, anchor);
	};

	root.addEventListener(
		'wheel',
		(event) => {
			const modifier =
				((event.ctrlKey || event.metaKey) && event.shiftKey) || (event.altKey && event.shiftKey);
			if (!modifier || event.deltaY === 0) return;
			event.preventDefault();
			event.stopPropagation();

			// Trackpad pinch sends many small deltas, a wheel sends ±100 — the
			// exponential keeps both usable.
			const factor = Math.min(1.6, Math.max(0.625, Math.exp(-event.deltaY * 0.0025)));
			const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, currentZoom * factor));
			pending = { zoom, anchor: makeAnchor(event.clientX) };
			if (scheduled) return;
			scheduled = true;
			if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
				window.requestAnimationFrame(flush);
			} else {
				flush();
			}
		},
		{ passive: false },
	);
}

const GUTTER_FONT_SIZE = 12;

/** Whatever the left column shows for a row: a custom property or the bar label. */
function gutterText(row: GanttRow, settings: RenderSettings): string {
	if (row.leftText) return row.leftText;
	return settings.labelPosition === 'left' ? row.title : '';
}

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 8;
const ZOOM_STEP = 1.25;

/** Next zoom level in the given direction, clamped and rounded to 1%. */
export function stepZoom(current: number, direction: 1 | -1): number {
	const base = Number.isFinite(current) && current > 0 ? current : 1;
	const next = direction > 0 ? base * ZOOM_STEP : base / ZOOM_STEP;
	return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(next * 100) / 100));
}

function renderZoomControls(
	parent: HTMLElement,
	zoom: number,
	controller: () => GanttController,
): void {
	const box = parent.createDiv({ cls: 'history-gantt__zoom' });

	const button = (label: string, title: string, action: () => void, extraClass = ''): HTMLElement => {
		const el = box.createEl('button', { cls: `hg-zoom__btn ${extraClass}`.trim(), text: label });
		el.setAttribute('type', 'button');
		el.setAttribute('aria-label', title);
		el.setAttribute('title', title);
		el.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			action();
		});
		return el;
	};

	button('−', '缩小时间轴（⌘/Ctrl + Shift + 滚轮，或 Alt + Shift + 滚轮）', () => controller().zoomBy(-1));

	const value = box.createSpan({ cls: 'hg-zoom__value', text: `${Math.round(zoom * 100)}%` });
	value.setAttribute('title', '当前横向缩放比例（点「适应宽度」回到 100%）');

	button('＋', '放大时间轴（⌘/Ctrl + Shift + 滚轮，或 Alt + Shift + 滚轮）', () => controller().zoomBy(1));

	if (Math.abs(zoom - 1) > 0.001) {
		button('适应宽度', '回到适应宽度（100%）', () => controller().zoomFit(), 'hg-zoom__btn--fit');
	}
}

function computeGutter(data: GanttData, settings: RenderSettings): number {
	const thumb =
		settings.thumbPlacement === 'gutter' && settings.thumbSize > 0 ? settings.thumbSize + 10 : 0;
	let widest = 0;
	for (const row of data.rows) {
		const text = gutterText(row, settings);
		if (text) widest = Math.max(widest, estimateTextWidth(text, GUTTER_FONT_SIZE));
	}
	const textWidth = widest > 0 ? Math.min(260, Math.max(72, widest + 18)) : 0;
	return thumb + textWidth;
}

function buildSlots(rows: GanttRow[], rowHeight: number): Slot[] {
	const slots: Slot[] = [];
	const hasGroups = rows.some((row) => row.groupLabel !== null);
	let top = 0;
	let currentGroup: string | null | undefined;
	for (const row of rows) {
		if (hasGroups && row.groupLabel !== currentGroup) {
			slots.push({ kind: 'group', label: row.groupLabel ?? '未分组', top });
			top += GROUP_HEIGHT;
			currentGroup = row.groupLabel;
		}
		slots.push({ kind: 'row', row, top });
		top += rowHeight;
	}
	return slots;
}

function renderGutterCell(
	cell: HTMLElement,
	row: GanttRow,
	settings: RenderSettings,
	input: RenderInput,
): void {
	if (settings.thumbPlacement === 'gutter' && settings.thumbSize > 0) {
		renderAvatar(cell, row, settings.thumbSize, 'gutter', input);
		cell.classList.add('has-thumb');
	}
	const text = gutterText(row, settings);
	if (text) {
		const label = cell.createDiv({ cls: 'hg-rowlabel', text });
		label.style.fontSize = `${GUTTER_FONT_SIZE}px`;
		label.setAttribute('title', row.tooltip);
		bindOpen(label, row.path, input);
	}
}

/**
 * The portrait, either as the first cell of the left column or as the first
 * chip inside the bar. Notes without an image fall back to a coloured dot.
 */
function renderAvatar(
	parent: HTMLElement,
	row: GanttRow,
	size: number,
	context: 'gutter' | 'inline',
	input: RenderInput,
): void {
	const url = row.imagePath ? input.resolveImageUrl(row.imagePath) : null;
	if (url) {
		const img = parent.createEl('img', { cls: `hg-thumb hg-thumb--${context}` });
		img.src = url;
		img.setAttribute('alt', row.title);
		img.setAttribute('loading', 'lazy');
		img.setAttribute('title', row.tooltip);
		img.style.width = `${size}px`;
		img.style.height = `${size}px`;
		bindOpen(img, row.path, input);
		return;
	}
	const dot = parent.createDiv({ cls: `hg-thumb hg-thumb--empty hg-thumb--${context}` });
	dot.style.width = `${size}px`;
	dot.style.height = `${size}px`;
	if (context === 'inline') {
		dot.style.background = withAlpha(row.textColor, 0.2);
		dot.style.color = row.textColor;
	} else {
		dot.style.background = withAlpha(row.color, 0.85);
	}
	dot.setText(firstGlyph(row.title));
	dot.setAttribute('title', row.tooltip);
	bindOpen(dot, row.path, input);
}

function renderBar(
	layer: HTMLElement,
	row: GanttRow,
	top: number,
	scale: Scale,
	barHeight: number,
	rowHeight: number,
	settings: RenderSettings,
	input: RenderInput,
): void {
	const startX = scale.x(row.startT);
	const endX = scale.x(row.endT);
	const middle = top + rowHeight / 2;
	const inlineAvatar = settings.thumbPlacement === 'bar' && settings.thumbSize > 0;
	const avatarPx = inlineAvatar ? Math.max(11, Math.min(settings.thumbSize, barHeight - 4)) : 0;
	const avatarGap = avatarPx > 0 ? avatarPx + 7 : 0;

	if (row.point) {
		if (avatarPx > 0) {
			const avatar = layer.createDiv({ cls: 'hg-avatar-slot' });
			avatar.style.left = `${Math.max(2, startX - avatarPx - 7)}px`;
			avatar.style.top = `${middle}px`;
			avatar.style.width = `${avatarPx}px`;
			avatar.style.height = `${avatarPx}px`;
			renderAvatar(avatar, row, avatarPx, 'inline', input);
		}
		const dot = layer.createDiv({ cls: 'hg-point' });
		dot.style.left = `${startX}px`;
		dot.style.top = `${middle}px`;
		dot.style.background = row.color;
		dot.setAttribute('title', row.tooltip);
		bindOpen(dot, row.path, input);
		if (settings.labelPosition !== 'left') {
			placeOutsideLabel(layer, row, startX + 12, middle, settings, input);
		}
		return;
	}

	const width = Math.max(MIN_BAR_WIDTH, endX - startX);
	const bar = layer.createDiv({ cls: 'hg-bar' });
	bar.style.left = `${startX}px`;
	bar.style.top = `${middle - barHeight / 2}px`;
	bar.style.width = `${width}px`;
	bar.style.height = `${barHeight}px`;
	bar.style.background = row.color;
	bar.style.color = row.textColor;
	bar.setAttribute('title', row.tooltip);
	bindOpen(bar, row.path, input);

	// The portrait travels with the bar: inside it when there is room, right
	// before it when the bar is too short.
	const placeAvatarOutside = (): void => {
		if (avatarPx <= 0) return;
		const slot = layer.createDiv({ cls: 'hg-avatar-slot' });
		slot.style.left = `${Math.max(2, startX - avatarPx - 7)}px`;
		slot.style.top = `${middle}px`;
		slot.style.width = `${avatarPx}px`;
		slot.style.height = `${avatarPx}px`;
		renderAvatar(slot, row, avatarPx, 'inline', input);
	};

	if (settings.labelPosition === 'left') {
		// No text inside the bar, but the portrait can still live in it.
		if (avatarPx > 0) {
			if (width >= avatarPx + 8) renderAvatar(bar, row, avatarPx, 'inline', input);
			else placeAvatarOutside();
		}
		return;
	}

	const labelWidth = estimateTextWidth(row.title, settings.fontSize) + 16;
	const insideWidth = labelWidth + avatarGap;
	if (settings.labelPosition === 'inside' && width >= insideWidth) {
		if (avatarPx > 0) renderAvatar(bar, row, avatarPx, 'inline', input);
		bar.createSpan({ cls: 'hg-bar__label', text: row.title });
		return;
	}
	placeAvatarOutside();
	placeOutsideLabel(layer, row, startX + width + 8, middle, settings, input);
}

function placeOutsideLabel(
	layer: HTMLElement,
	row: GanttRow,
	left: number,
	middle: number,
	settings: RenderSettings,
	input: RenderInput,
): void {
	const label = layer.createDiv({ cls: 'hg-bar__label hg-bar__label--outside', text: row.title });
	label.style.left = `${left}px`;
	label.style.top = `${middle}px`;
	label.style.fontSize = `${settings.fontSize}px`;
	label.setAttribute('title', row.tooltip);
	bindOpen(label, row.path, input);
}

function firstGlyph(text: string): string {
	const trimmed = text.trim();
	if (!trimmed) return '·';
	return [...trimmed][0] ?? '·';
}

function bindOpen(el: HTMLElement, path: string, input: RenderInput): void {
	el.classList.add('is-clickable');
	el.setAttribute('tabindex', '0');
	// Hover focus compares these, so a bar, its portrait and its event marker
	// all light up together.
	el.setAttribute('data-hg-path', path);
	el.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		input.onOpenFile(path, event.ctrlKey || event.metaKey);
	});
	el.addEventListener('auxclick', (event) => {
		if (event.button === 1) {
			event.preventDefault();
			input.onOpenFile(path, true);
		}
	});
	el.addEventListener('keydown', (event) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			input.onOpenFile(path, event.ctrlKey || event.metaKey);
		}
	});
	bindHover(el, path, input);
}

/**
 * Hover focus: while the pointer is over a bar / portrait / event marker, every
 * other entry fades to grey so overlapping spans stay tellable apart.
 *
 * Everything that belongs to the hovered note (its bar, its portrait and its
 * event marker) keeps full colour.
 */
function attachFocusMode(root: HTMLElement): void {
	let current: string | null = null;

	const clear = (): void => {
		root.classList.remove('is-focusing');
		if (typeof root.querySelectorAll !== 'function') return;
		root.querySelectorAll('.is-focused').forEach((el) => el.classList.remove('is-focused'));
	};

	const focus = (path: string): void => {
		root.classList.add('is-focusing');
		if (typeof root.querySelectorAll !== 'function') return;
		root.querySelectorAll('.is-focused').forEach((el) => el.classList.remove('is-focused'));
		const escaped =
			typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
				? CSS.escape(path)
				: path.replace(/["\\]/g, '\\$&');
		root.querySelectorAll(`[data-hg-path="${escaped}"]`).forEach((el) => el.classList.add('is-focused'));
	};

	root.addEventListener('mouseover', (event) => {
		const target = event.target as (HTMLElement & { closest?: (selector: string) => HTMLElement | null }) | null;
		const host = target && typeof target.closest === 'function' ? target.closest('[data-hg-path]') : null;
		const path = host?.getAttribute('data-hg-path') ?? null;
		if (path === current) return;
		current = path;
		if (path) focus(path);
		else clear();
	});

	// Leaving the chart (or the whole view) drops the focus again.
	root.addEventListener('mouseleave', () => {
		current = null;
		clear();
	});
}

function bindHover(el: HTMLElement, path: string, input: RenderInput): void {
	el.setAttribute('data-href', path);
	el.addEventListener('mouseover', (event) => input.onHoverFile(event, el, path));
}
