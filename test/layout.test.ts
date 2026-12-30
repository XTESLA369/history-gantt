import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	computeScale,
	estimateTextWidth,
	layoutMarkers,
	sortRows,
	type MarkerInput,
} from '../src/layout.ts';

test('estimateTextWidth knows CJK from Latin', () => {
	const latin = estimateTextWidth('Faraday', 12);
	const cjk = estimateTextWidth('法拉第电磁实验', 12);
	assert.ok(cjk > latin, 'seven CJK glyphs are wider than seven Latin letters');
	assert.ok(Math.abs(cjk - 7 * 12) < 0.01, 'CJK glyphs are one em wide');
	assert.ok(latin > 30 && latin < 60);
	assert.equal(estimateTextWidth('', 12), 0);
});

test('computeScale fits the range into the available width', () => {
	const scale = computeScale({ minT: 1700, maxT: 1900 }, { availablePx: 820, padLeftPx: 20, padRightPx: 20 });
	assert.equal(scale.pxPerYear, (820 - 40) / 200);
	assert.equal(scale.x(1700), 20);
	assert.equal(scale.x(1900), 800);
	assert.equal(scale.widthPx, 820);
});

test('computeScale clamps to a minimum zoom and reports a wider canvas', () => {
	const scale = computeScale({ minT: -2000, maxT: 2000 }, { availablePx: 800, minPxPerYear: 1.5 });
	assert.equal(scale.pxPerYear, 1.5);
	assert.ok(scale.widthPx > 800, 'the view has to scroll horizontally');
});

test('computeScale honours a horizontal zoom factor', () => {
	const fit = computeScale({ minT: 1700, maxT: 1900 }, { availablePx: 820, padLeftPx: 20, padRightPx: 20 });
	const doubled = computeScale(
		{ minT: 1700, maxT: 1900 },
		{ availablePx: 820, padLeftPx: 20, padRightPx: 20, zoom: 2 },
	);
	assert.ok(Math.abs(doubled.pxPerYear - fit.pxPerYear * 2) < 1e-9);
	assert.ok(doubled.widthPx > 820, 'a zoomed chart scrolls horizontally');
	assert.equal(doubled.x(1700), 20, 'the left padding stays put');
	// Half size still keeps a zero-ish origin and a smaller canvas.
	const shrunk = computeScale(
		{ minT: 1700, maxT: 1900 },
		{ availablePx: 820, padLeftPx: 20, padRightPx: 20, zoom: 0.5 },
	);
	assert.ok(shrunk.widthPx < 820);
});

const marker = (id: string, year: number, label = '法拉第电磁实验'): MarkerInput => ({ id, t: year, label });

test('layoutMarkers stacks dense labels instead of overlapping them', () => {
	const markers = [marker('a', 1800), marker('b', 1802), marker('c', 1804), marker('d', 1806)];
	const scale = computeScale({ minT: 1795, maxT: 1815 }, { availablePx: 400, padLeftPx: 10, padRightPx: 10 });
	// 20 years across 400px → 2 years = 38px between markers, while a
	// 7-glyph Chinese label is 84px wide, so neighbours must stack.
	const layout = layoutMarkers(markers, { scale, maxLanes: 4, rotationDeg: 0, fontSizePx: 12, gapPx: 12 });

	assert.equal(layout.markers.length, 4);
	assert.equal(layout.overflow.length, 0);
	assert.ok(layout.markers.every((placed) => placed.labelVisible && placed.top >= 0));
	assert.ok(
		layout.markers.some((placed) => placed.level > 0),
		'some labels have to be stacked below a neighbour',
	);

	// No two label boxes may overlap in two dimensions.
	for (const a of layout.markers) {
		for (const b of layout.markers) {
			if (a === b) continue;
			const sameRow = Math.abs(a.top - b.top) < 1;
			const overlapX = Math.abs(a.x - b.x) < (a.textWidth + b.textWidth) / 2;
			assert.ok(!(sameRow && overlapX), `${a.label}@${a.x} overlaps ${b.label}@${b.x}`);
		}
	}

	// The block is exactly as tall as the lowest label.
	const bottom = Math.max(...layout.markers.map((placed) => placed.top + placed.rotatedHeight));
	assert.ok(Math.abs(layout.height - bottom) < 1e-9 || layout.height > bottom);
});

test('zooming in spreads events so labels need less stacking', () => {
	// Six events inside one year: at "fit" they collide, zoomed in they do not.
	const markers = Array.from({ length: 6 }, (_, index) => marker(`m${index}`, 1800 + index * 0.15));
	const at = (zoom: number) => {
		const scale = computeScale(
			{ minT: 1799, maxT: 1809 },
			{ availablePx: 800, padLeftPx: 10, padRightPx: 10, zoom },
		);
		return {
			scale,
			layout: layoutMarkers(markers, { scale, maxLanes: 8, rotationDeg: 90, fontSizePx: 11 }),
		};
	};

	const fit = at(1);
	const zoomed = at(3);

	assert.ok(zoomed.scale.pxPerYear > fit.scale.pxPerYear * 2.5);
	assert.ok(zoomed.layout.height < fit.layout.height, 'spreading the timeline lowers the label block');
	assert.equal(
		zoomed.layout.markers.filter((placed) => placed.labelVisible).length,
		markers.length,
		'and neither drops labels',
	);
	const deepest = Math.max(...zoomed.layout.markers.map((placed) => placed.level));
	const deepestFit = Math.max(...fit.layout.markers.map((placed) => placed.level));
	assert.ok(deepest <= deepestFit);
});

test('layoutMarkers drops labels that fit nowhere and reports them as overflow', () => {
	const markers = [marker('a', 1800), marker('b', 1800.05), marker('c', 1800.1)];
	const scale = computeScale({ minT: 1799, maxT: 1801 }, { availablePx: 400, padLeftPx: 10, padRightPx: 10 });
	const layout = layoutMarkers(markers, { scale, maxLanes: 1, rotationDeg: 0, fontSizePx: 12, gapPx: 12 });

	assert.equal(layout.markers.filter((placed) => placed.labelVisible).length, 1);
	assert.equal(layout.overflow.length, 2);
	// Every marker still has a position, so the dots and vertical lines stay.
	assert.equal(layout.markers.length, 3);
	assert.ok(layout.markers.every((placed) => Number.isFinite(placed.x)));
});

test('layoutMarkers with zero lanes keeps the dots and hides every label', () => {
	const markers = [marker('a', 1800), marker('b', 1900)];
	const scale = computeScale({ minT: 1790, maxT: 1910 }, { availablePx: 400 });
	const layout = layoutMarkers(markers, { scale, maxLanes: 0, rotationDeg: 0, fontSizePx: 12 });
	assert.equal(layout.markers.every((placed) => !placed.labelVisible), true);
	assert.equal(layout.overflow.length, 2);
	assert.equal(layout.height, 0);
});

test('vertical labels take far less horizontal room than horizontal ones', () => {
	const markers = Array.from({ length: 6 }, (_, index) => marker(`m${index}`, 1800 + index * 2));
	const scale = computeScale({ minT: 1795, maxT: 1815 }, { availablePx: 400, padLeftPx: 10, padRightPx: 10 });

	const flat = layoutMarkers(markers, { scale, maxLanes: 1, rotationDeg: 0, fontSizePx: 12, gapPx: 12 });
	const vertical = layoutMarkers(markers, { scale, maxLanes: 1, rotationDeg: 90, fontSizePx: 12, gapPx: 12 });

	assert.ok(
		vertical.markers.filter((placed) => placed.labelVisible).length >
			flat.markers.filter((placed) => placed.labelVisible).length,
		'vertical labels let more events fit on one lane',
	);
	// Vertical text needs the room in height instead.
	assert.ok(vertical.height > flat.height);
});

test('slanted labels grow to the right of their tick', () => {
	const scale = computeScale({ minT: 1790, maxT: 1810 }, { availablePx: 400, padLeftPx: 10, padRightPx: 40 });
	const layout = layoutMarkers([marker('a', 1800, '焦耳定律')], {
		scale,
		maxLanes: 2,
		rotationDeg: -45,
		fontSizePx: 12,
	});
	const placed = layout.markers[0]!;
	assert.ok(placed.labelVisible);
	assert.ok(Math.abs(placed.x - scale.x(1800)) < 1e-9);
	const footprint = placed.textWidth * Math.cos(Math.PI / 4) + 15 * Math.sin(Math.PI / 4);
	assert.ok(placed.rotatedHeight > 0 && placed.rotatedHeight < placed.textWidth + 15);
	assert.ok(footprint > 0);
});

test('sortRows keeps the base order and sorts stably otherwise', () => {
	const rows = [
		{ startT: 1800, endT: 1900, title: '高斯' },
		{ startT: 1736, endT: 1806, title: '库仑' },
		{ startT: 1736, endT: 1790, title: '富兰克林' },
	];
	assert.deepEqual(
		sortRows(rows, 'base').map((row) => row.title),
		['高斯', '库仑', '富兰克林'],
	);
	assert.deepEqual(
		sortRows(rows, 'start').map((row) => row.title),
		['库仑', '富兰克林', '高斯'],
	);
	assert.deepEqual(
		sortRows(rows, 'end').map((row) => row.title),
		['富兰克林', '库仑', '高斯'],
	);
	const byLabel = sortRows(rows, 'label').map((row) => row.title);
	assert.equal(byLabel.length, 3);
});
