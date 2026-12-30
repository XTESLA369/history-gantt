import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	buildColorMap,
	contrastText,
	DEFAULT_PALETTE,
	parseOverrides,
	parsePalette,
	rowPalette,
	withAlpha,
} from '../src/colors.ts';

test('parsePalette keeps usable colours and falls back to the default palette', () => {
	assert.deepEqual(parsePalette('#ff0000, #00ff00\nrgb(1, 2, 3)'), ['#ff0000', '#00ff00', 'rgb(1, 2, 3)']);
	assert.deepEqual(parsePalette('   '), DEFAULT_PALETTE);
	assert.deepEqual(parsePalette('not a colour at all'), DEFAULT_PALETTE);
	assert.ok(parsePalette('tomato, #abc').includes('tomato'));
});

test('parseOverrides reads key=colour lines and ignores junk', () => {
	const overrides = parseOverrides('公式定义=#4f8df5\n实验发现 = #f2994a ; 垃圾行\n=x\n#ff0000');
	assert.deepEqual(overrides, { '公式定义': '#4f8df5', '实验发现': '#f2994a' });
	assert.deepEqual(parseOverrides(''), {});
});

test('buildColorMap gives every key its own colour, deterministically', () => {
	const keys = ['实验发现', '公式定义', '原创发明'];
	const first = buildColorMap(keys);
	const again = buildColorMap([keys[2]!, keys[0]!, keys[1]!]);
	assert.equal(new Set([...first.values()]).size, 3, 'no two keys share a colour');
	for (const key of keys) {
		assert.equal(first.get(key), again.get(key), `${key} must keep its colour when the input order changes`);
	}
	assert.equal(buildColorMap([]).size, 0);
});

test('buildColorMap wraps around the palette and honours overrides', () => {
	const many = Array.from({ length: 13 }, (_, index) => `key-${String(index).padStart(2, '0')}`);
	const map = buildColorMap(many);
	assert.equal(new Set(map.values()).size, DEFAULT_PALETTE.length);

	const overridden = buildColorMap(['a', 'b'], ['#111111', '#222222'], { b: '#abcdef' });
	assert.equal(overridden.get('b'), '#abcdef');
	assert.ok(overridden.get('a') === '#111111' || overridden.get('a') === '#222222');
});

test('rowPalette keeps the palette for short lists and spreads hues for long ones', () => {
	assert.deepEqual(rowPalette(3), DEFAULT_PALETTE);
	assert.equal(rowPalette(20).length, 20);
	assert.equal(new Set(rowPalette(20)).size, 20, 'twenty rows get twenty different colours');
	assert.ok(rowPalette(20).every((color) => /^#[0-9a-f]{6}$/.test(color)));
	// Evenly spaced hues produce readable bars, not near-black or near-white.
	assert.ok(rowPalette(20).every((color) => {
		const text = contrastText(color);
		return text === '#ffffff' || text === '#12161f';
	}));
});

test('contrastText picks readable text for light and dark bars', () => {
	assert.equal(contrastText('#ffffff'), '#12161f');
	assert.equal(contrastText('#000000'), '#ffffff');
	assert.equal(contrastText('#e3c341'), '#12161f');
	assert.equal(contrastText('#4f8df5'), '#ffffff');
});

test('withAlpha converts hex to rgba and leaves unknown colours alone', () => {
	assert.equal(withAlpha('#4f8df5', 0.5), 'rgba(79, 141, 245, 0.5)');
	assert.equal(withAlpha('#abc', 0.25), 'rgba(170, 187, 204, 0.25)');
	assert.equal(withAlpha('tomato', 0.5), 'tomato');
	assert.equal(withAlpha('#4f8df5', 5), 'rgba(79, 141, 245, 1)');
});
