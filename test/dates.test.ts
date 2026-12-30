import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	buildTicks,
	decimalYear,
	formatDateLabel,
	padDomain,
	parseDateInput,
	parseDateString,
	partsFromDecimalYear,
} from '../src/dates.ts';

test('decimalYear maps a calendar date into a fraction of the year', () => {
	assert.equal(decimalYear(1785), 1785);
	// Jan 1st of any year is exactly the integer year.
	assert.equal(decimalYear(1736, 1, 1), 1736);
	// Mid-year is close to .5, and leap years shift by a day.
	assert.ok(Math.abs(decimalYear(1736, 7, 1) - 1736.5) < 0.01);
	assert.ok(decimalYear(1736, 7, 1) > decimalYear(1737, 7, 1) - 1.001);
	assert.ok(decimalYear(1736, 12, 31) > 1736.99);
	// Leap year handling: 1800 is not a leap year, 1804 is.
	assert.ok(Math.abs(decimalYear(1804, 3, 1) - 1804 - 60 / 366) < 1e-9);
	assert.ok(Math.abs(decimalYear(1800, 3, 1) - 1800 - 59 / 365) < 1e-9);
});

test('partsFromDecimalYear round-trips through decimalYear', () => {
	for (const [year, month, day] of [
		[1736, 6, 14],
		[1806, 8, 23],
		[2026, 12, 30],
		[1804, 2, 29],
		[1785, 1, 1],
	]) {
		const t = decimalYear(year!, month!, day!);
		const parts = partsFromDecimalYear(t);
		assert.deepEqual(parts, { year: year!, month: month!, day: day! });
	}
});

test('parseDateString understands the shapes history notes use', () => {
	assert.equal(parseDateString('1785')?.precision, 'year');
	assert.equal(parseDateString('1785')?.t, 1785);
	assert.equal(parseDateString('1736-06-14')?.label, '1736-06-14');
	assert.equal(parseDateString('1736/6/14')?.label, '1736-06-14');
	assert.equal(parseDateString('1736年6月14日')?.label, '1736-06-14');
	assert.equal(parseDateString('1785年')?.precision, 'year');
	assert.equal(parseDateString('1736-06-14T00:00:00')?.precision, 'day');
	assert.equal(parseDateString('1785-06')?.precision, 'month');
	assert.equal(parseDateString('500 BC')?.year, -499);
	assert.equal(parseDateString('公元前500')?.year, -499);
	assert.equal(parseDateString(''), null);
	assert.equal(parseDateString('无'), null);
	assert.equal(parseDateString('1785-13-01'), null);
});

test('parseDateInput handles Bases values, dates and numbers', () => {
	// PrimitiveValue-like object (what `entry.getValue()` returns).
	const stringValue = { data: '1785', toString: () => '1785' };
	assert.equal(parseDateInput(stringValue)?.t, 1785);

	// A DateValue that only exposes toString() — the case the bundle relies on.
	const dateValue = { toString: () => '1736-06-14' };
	assert.equal(parseDateInput(dateValue)?.label, '1736-06-14');

	// NumberValue / bare number.
	assert.equal(parseDateInput({ data: 1831, toString: () => '1831' })?.t, 1831);

	// A real Date (what a YAML date becomes once Obsidian parses it).
	const date = new Date(1806, 7, 23);
	const parsed = parseDateInput(date);
	assert.equal(parsed?.label, '1806-08-23');

	// ListValue-ish value: first usable entry wins.
	const listValue = {
		length: () => 2,
		get: (index: number) => ({ data: index === 0 ? '' : '1841', toString: () => (index === 0 ? '' : '1841') }),
	};
	assert.equal(parseDateInput(listValue)?.t, 1841);

	assert.equal(parseDateInput(null), null);
	assert.equal(parseDateInput(undefined), null);
	assert.equal(parseDateInput('   '), null);
});

test('formatDateLabel renders BC years readably', () => {
	assert.equal(formatDateLabel(1785, 'year'), '1785');
	// Astronomical year -499 is 500 BC, and it is what `500 BC` parses to.
	assert.equal(formatDateLabel(decimalYear(-499, 1, 1), 'year'), '公元前500');
	assert.equal(parseDateString('公元前500')?.label, '公元前500');
});

test('buildTicks picks a step that keeps labels apart', () => {
	// 220 years across 900px → about 4px per year, so 20-year ticks.
	const wide = buildTicks(1720, 1940, 4.1, 64);
	const gaps = wide.slice(1).map((tick, index) => tick.t - wide[index]!.t);
	const step = gaps[0]!;
	assert.ok(step >= 10, `expected a coarse step, got ${step}`);
	assert.ok(step * 4.1 >= 64, 'labels must be at least minGapPx apart');
	assert.ok(wide.every((tick) => tick.t >= 1720 && tick.t <= 1940));
	assert.ok(wide.every((tick) => Number.isInteger(tick.t)));

	// Zoomed way in, the axis switches to months instead of 1736.02.
	const narrow = buildTicks(1736.0, 1736.5, 1200, 64);
	assert.ok(narrow.length > 0);
	assert.ok(narrow.every((tick) => /^\d{4}-\d{2}$/.test(tick.label)), 'short spans use month ticks');
});

test('buildTicks survives degenerate ranges', () => {
	assert.deepEqual(buildTicks(1785, 1785, 4), []);
	assert.deepEqual(buildTicks(1785, 1790, 0), []);
});

test('padDomain opens a window around a single point', () => {
	const point = padDomain(1785, 1785);
	assert.ok(point.minT < 1785 && point.maxT > 1785);
	const span = padDomain(1706, 1955);
	assert.ok(span.minT < 1706 && span.maxT > 1955);
	assert.ok(span.maxT - span.minT > 249);
});
