/**
 * Pure layout maths: the x-axis scale, text measuring and — the interesting bit
 * — the collision-free placement of the vertical event markers.
 *
 * The old chart piled every event label onto one row, which turns into an
 * unreadable smear as soon as two events are a few years apart. Here labels are
 * packed into lanes, optionally rotated, and whatever does not fit is reported
 * as overflow instead of being drawn on top of its neighbour.
 */

/** Rough text width that knows the difference between `i` and `电`. */
export function estimateTextWidth(text: string, fontSizePx: number): number {
	let em = 0;
	for (const ch of text) {
		const code = ch.codePointAt(0) ?? 0;
		if (code === 0xfe0f || code === 0x200d || code === 0xfe0e) continue; // variation selectors / ZWJ
		if (isWide(code)) em += 1;
		else if (code >= 0x1f000) em += 1.15;
		else if (ch === ' ') em += 0.28;
		else em += 0.55;
	}
	return em * fontSizePx;
}

function isWide(code: number): boolean {
	return (
		(code >= 0x1100 && code <= 0x115f) ||
		(code >= 0x2e80 && code <= 0x303e) ||
		(code >= 0x3041 && code <= 0x33ff) ||
		(code >= 0x3400 && code <= 0x4dbf) ||
		(code >= 0x4e00 && code <= 0x9fff) ||
		(code >= 0xa000 && code <= 0xa4cf) ||
		(code >= 0xac00 && code <= 0xd7a3) ||
		(code >= 0xf900 && code <= 0xfaff) ||
		(code >= 0xfe30 && code <= 0xfe6f) ||
		(code >= 0xff00 && code <= 0xff60) ||
		(code >= 0xffe0 && code <= 0xffe6) ||
		(code >= 0x20000 && code <= 0x3fffd)
	);
}

export interface TimeRange {
	minT: number;
	maxT: number;
}

export interface ScaleOptions {
	/** Chart width available for drawing (excluding side padding). */
	availablePx: number;
	/** Side padding kept free so labels anchored at the ends stay inside. */
	padLeftPx?: number;
	padRightPx?: number;
	/** Lower bound for the zoom level; below it the chart scrolls horizontally. */
	minPxPerYear?: number;
	/** Upper bound for the zoom level. */
	maxPxPerYear?: number;
	/** 1 = fit the available width, >1 stretches the timeline (and scrolls). */
	zoom?: number;
}

export interface Scale {
	pxPerYear: number;
	/** Full drawing width in pixels, padding included. */
	widthPx: number;
	padLeftPx: number;
	padRightPx: number;
	minT: number;
	maxT: number;
	/** Pixel x for a decimal year. */
	x: (t: number) => number;
}

export function computeScale(range: TimeRange, options: ScaleOptions): Scale {
	const padLeftPx = Math.max(0, options.padLeftPx ?? 12);
	const padRightPx = Math.max(0, options.padRightPx ?? 12);
	const minPxPerYear = options.minPxPerYear ?? 1.5;
	const maxPxPerYear = options.maxPxPerYear ?? 400;
	const span = Math.max(1e-6, range.maxT - range.minT);
	const zoom = Math.min(20, Math.max(0.2, options.zoom ?? 1));
	const rawPxPerYear = ((Math.max(options.availablePx, 80) - padLeftPx - padRightPx) / span) * zoom;
	const pxPerYear = Math.min(maxPxPerYear, Math.max(minPxPerYear, rawPxPerYear));
	const widthPx = span * pxPerYear + padLeftPx + padRightPx;
	return {
		pxPerYear,
		widthPx,
		padLeftPx,
		padRightPx,
		minT: range.minT,
		maxT: range.maxT,
		x: (t: number) => padLeftPx + (t - range.minT) * pxPerYear,
	};
}

/**
 * Line height used for marker labels (also in styles.css).
 * Vertical text is one "line" wide, so a tight value buys horizontal room.
 */
export const MARKER_LINE_HEIGHT = 1.15;

export interface MarkerInput {
	id: string;
	t: number;
	label: string;
}

export interface MarkerLayoutOptions {
	scale: Scale;
	/** How many label lanes may be used; `0` renders dots only. */
	maxLanes: number;
	/**
	 * Label rotation in degrees:
	 * `0` horizontal (centred on the tick), negative = slanted up-right,
	 * positive = vertical, reading downwards.
	 */
	rotationDeg: number;
	fontSizePx: number;
	/** Minimum horizontal air between two labels. */
	gapPx?: number;
	/** Minimum vertical air between two lanes. */
	laneGapPx?: number;
}

export interface PlacedMarker {
	id: string;
	label: string;
	t: number;
	x: number;
	/** Top offset (px) inside the label block, `-1` when the label did not fit. */
	top: number;
	/** False when the label has to be dropped (the dot is still drawn). */
	labelVisible: boolean;
	textWidth: number;
	rotatedHeight: number;
	/** 0 = top band, 1 = stacked below one overlapping label, … */
	level: number;
}

export interface MarkerLayout {
	markers: PlacedMarker[];
	/** Total height the label block needs. */
	height: number;
	/** Ids of markers whose label did not fit. */
	overflow: string[];
}

/**
 * Packs marker labels below the axis.
 *
 * Equal-height lanes waste a lot of space: one long name pushed an entire band
 * of short names down. Instead every label is placed at the highest position
 * that does not collide with a neighbour, so the block is only as tall as the
 * labels that actually overlap. `maxLanes` caps how deep a label may be
 * stacked; whatever does not fit is reported as overflow (its dot and vertical
 * line are still drawn).
 */
export function layoutMarkers(markers: MarkerInput[], options: MarkerLayoutOptions): MarkerLayout {
	const { scale, fontSizePx } = options;
	const maxLanes = Math.max(0, Math.floor(options.maxLanes));
	const gapPx = options.gapPx ?? 10;
	const laneGapPx = options.laneGapPx ?? 2;
	const rotationDeg = options.rotationDeg;
	const rad = (Math.abs(rotationDeg) % 180) * (Math.PI / 180);
	// Matches `line-height` of `.hg-marker-label` in styles.css: keeping the two
	// in sync is what makes the measured footprint match the rendered one.
	const lineHeight = fontSizePx * MARKER_LINE_HEIGHT;

	const ordered = markers
		.map((marker, index) => ({ marker, index }))
		.sort((a, b) => a.marker.t - b.marker.t || a.index - b.index)
		.map((item) => item.marker);

	interface Box {
		x0: number;
		x1: number;
		y0: number;
		y1: number;
	}

	const boxes: Box[] = [];
	const placed: PlacedMarker[] = [];
	const overflow: string[] = [];

	for (const marker of ordered) {
		const x = scale.x(marker.t);
		const textWidth = estimateTextWidth(marker.label, fontSizePx);
		const rotatedHeight = textWidth * Math.sin(rad) + lineHeight * Math.cos(rad);
		const footprint = textWidth * Math.cos(rad) + lineHeight * Math.sin(rad);
		// Where the label box starts relative to the tick:
		// horizontal labels are centred, slanted and vertical ones start at the
		// tick and grow to the right.
		const left = rotationDeg === 0 ? x - footprint / 2 : x;
		const right = left + footprint;

		let top = -1;
		let level = -1;

		if (maxLanes > 0) {
			// Only labels that overlap horizontally can push this one down.
			const neighbours = boxes.filter(
				(box) => box.x0 < right + gapPx && box.x1 + gapPx > left,
			);
			const candidates = [...new Set([0, ...neighbours.map((box) => box.y1 + laneGapPx)])].sort(
				(a, b) => a - b,
			);
			for (let index = 0; index < candidates.length; index++) {
				if (index >= maxLanes) break;
				const y0 = candidates[index]!;
				const y1 = y0 + rotatedHeight;
				const collides = neighbours.some(
					(box) => y0 < box.y1 + laneGapPx && y1 + laneGapPx > box.y0,
				);
				if (collides) continue;
				top = y0;
				level = index;
				break;
			}
		}

		if (top < 0) {
			overflow.push(marker.id);
		} else {
			boxes.push({ x0: left, x1: right, y0: top, y1: top + rotatedHeight });
		}

		placed.push({
			id: marker.id,
			label: marker.label,
			t: marker.t,
			x,
			top,
			level,
			labelVisible: top >= 0,
			textWidth,
			rotatedHeight: top >= 0 ? rotatedHeight : 0,
		});
	}

	// Order by position again so the DOM reads naturally.
	placed.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));

	const height = boxes.reduce((max, box) => Math.max(max, box.y1), 0);

	return { markers: placed, height, overflow };
}

export type SortMode = 'base' | 'start' | 'end' | 'label';

export interface SortableRow {
	startT: number;
	endT: number;
	title: string;
}

/** Keeps the base order by default; the other modes are stable sorts. */
export function sortRows<T extends SortableRow>(rows: T[], mode: SortMode): T[] {
	const indexed = rows.map((row, index) => ({ row, index }));
	if (mode === 'base') return rows;
	indexed.sort((a, b) => {
		let delta = 0;
		if (mode === 'start') delta = a.row.startT - b.row.startT;
		else if (mode === 'end') delta = a.row.endT - b.row.endT;
		else delta = a.row.title.localeCompare(b.row.title, 'zh-Hans-CN');
		return delta || a.index - b.index;
	});
	return indexed.map((item) => item.row);
}
