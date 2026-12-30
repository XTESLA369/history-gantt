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
	labelPosition: 'inside' | 'right' | 'left';
	/** Portrait thumbnail size in px; 0 turns the column off. */
	thumbSize: number;
	rowHeight: number;
	fontSize: number;
}

export interface RenderInput {
	data: GanttData;
	settings: RenderSettings;
	/** Width available for the whole view (thumbnails included). */
	availablePx: number;
	resolveImageUrl: (path: string) => string | null;
	onOpenFile: (path: string, newTab: boolean) => void;
	onHoverFile: (event: MouseEvent, target: HTMLElement, path: string) => void;
}

const AXIS_HEIGHT = 26;
const GROUP_HEIGHT = 22;
const MIN_BAR_WIDTH = 6;
/** Left + right padding of `.history-gantt` in styles.css. */
const ROOT_PADDING_X = 20;

type Slot =
	| { kind: 'group'; label: string; top: number }
	| { kind: 'row'; row: GanttRow; top: number };

export function renderHistoryGantt(container: HTMLElement, input: RenderInput): void {
	const { data, settings } = input;
	container.empty();
	const root = container.createDiv({ cls: 'history-gantt' });

	if (settings.title.trim()) {
		root.createDiv({ cls: 'history-gantt__title', text: settings.title.trim() });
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
		return;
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
	const barHeight = Math.max(10, Math.min(24, rowHeight - 8));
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
			const laneTop = markerLayout.laneTops[placed.lane] ?? 0;
			label.style.left = `${placed.x}px`;
			if (rotation === 0) {
				label.style.top = `${laneTop}px`;
				label.style.transform = 'translateX(-50%)';
			} else if (rotation < 0) {
				// Slanted up-right: the glyphs rise out of the tick.
				label.style.top = `${laneTop + placed.textWidth * sinR}px`;
				label.style.transformOrigin = '0 0';
				label.style.transform = `rotate(${rotation}deg)`;
			} else {
				// Vertical writing mode: CJK stays upright, Latin rotates by itself.
				label.classList.add('is-vertical');
				label.style.top = `${laneTop}px`;
			}
			label.style.color = marker.color;
			label.setAttribute('title', `${marker.label}\n${marker.dateLabel}`);
			bindOpen(label, marker.path, input);
		}
	}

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
}

function computeGutter(data: GanttData, settings: RenderSettings): number {
	const thumb = settings.thumbSize > 0 ? settings.thumbSize + 10 : 0;
	let labelWidth = 0;
	if (settings.labelPosition === 'left') {
		let widest = 0;
		for (const row of data.rows) {
			widest = Math.max(widest, estimateTextWidth(row.title, settings.fontSize));
		}
		labelWidth = Math.min(240, Math.max(96, widest + 18));
	}
	return thumb + labelWidth;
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
	if (settings.thumbSize > 0) {
		const url = row.imagePath ? input.resolveImageUrl(row.imagePath) : null;
		if (url) {
			const img = cell.createEl('img', { cls: 'hg-thumb' });
			img.src = url;
			img.setAttribute('alt', row.title);
			img.setAttribute('loading', 'lazy');
			img.setAttribute('title', row.tooltip);
			img.style.width = `${settings.thumbSize}px`;
			img.style.height = `${settings.thumbSize}px`;
			bindOpen(img, row.path, input);
			cell.classList.add('has-thumb');
		} else {
			const dot = cell.createDiv({ cls: 'hg-thumb hg-thumb--empty' });
			dot.style.width = `${settings.thumbSize}px`;
			dot.style.height = `${settings.thumbSize}px`;
			dot.style.background = withAlpha(row.color, 0.85);
			dot.setText(firstGlyph(row.title));
			dot.setAttribute('title', row.tooltip);
		}
	}
	if (settings.labelPosition === 'left') {
		const label = cell.createDiv({ cls: 'hg-rowlabel', text: row.title });
		label.setAttribute('title', row.tooltip);
		bindOpen(label, row.path, input);
	}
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

	if (row.point) {
		const dot = layer.createDiv({ cls: 'hg-point' });
		dot.style.left = `${startX}px`;
		dot.style.top = `${middle}px`;
		dot.style.background = row.color;
		dot.setAttribute('title', row.tooltip);
		bindOpen(dot, row.path, input);
		if (settings.labelPosition !== 'left') {
			placeOutsideLabel(layer, row, startX + 10, middle, settings, input);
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

	if (settings.labelPosition === 'left') return;

	const labelWidth = estimateTextWidth(row.title, settings.fontSize) + 16;
	if (settings.labelPosition === 'inside' && width >= labelWidth) {
		bar.createSpan({ cls: 'hg-bar__label', text: row.title });
		return;
	}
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

function bindHover(el: HTMLElement, path: string, input: RenderInput): void {
	el.setAttribute('data-href', path);
	el.addEventListener('mouseover', (event) => input.onHoverFile(event, el, path));
}
