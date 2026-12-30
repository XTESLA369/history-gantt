/**
 * Date maths for history-scale timelines.
 *
 * Everything the renderer positions is a *decimal year*: `1785.0` is midnight on
 * Jan 1st 1785, `1785.5` is roughly the middle of that year. One number for
 * every date keeps the layout code trivial, and it works just as well for a
 * five-century timeline as for a two-week one.
 */

export type TimePrecision = 'year' | 'month' | 'day';

export interface GanttDate {
	/** Decimal year — the value the layout is computed from. */
	t: number;
	/** Calendar year the date falls into. */
	year: number;
	precision: TimePrecision;
	/** Human readable text, e.g. `1736-06-14`, `1785` or `公元前500`. */
	label: string;
}

const MONTH_STARTS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/** Text form of a Bases `Value`, which is only ever `toString()`-able. */
function stringify(value: object): string {
	const textual = value as { toString?: () => string };
	return typeof textual.toString === 'function' ? textual.toString() : '';
}

export function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
	return isLeapYear(year) ? 366 : 365;
}

/** Day-of-year (0-based) of the first day of `month` (1-based). */
function monthStart(month: number, leap: boolean): number {
	return MONTH_STARTS[Math.min(12, Math.max(1, month)) - 1] + (leap && month > 2 ? 1 : 0);
}

/** Decimal year for a calendar date; `month` is 1-based. */
export function decimalYear(year: number, month = 1, day = 1): number {
	const safeMonth = Math.min(12, Math.max(1, Math.floor(month)));
	const leap = isLeapYear(year);
	let doy = monthStart(safeMonth, leap) + Math.floor(day) - 1;
	const max = daysInYear(year) - 1;
	if (doy > max) doy = max;
	if (doy < 0) doy = 0;
	return year + doy / daysInYear(year);
}

/** Inverse of {@link decimalYear}: the calendar parts behind a decimal year. */
export function partsFromDecimalYear(t: number): { year: number; month: number; day: number } {
	const year = Math.floor(t);
	const leap = isLeapYear(year);
	const total = daysInYear(year);
	const doy = Math.min(total - 1, Math.max(0, Math.round((t - year) * total)));
	let month = 1;
	while (month < 12 && monthStart(month + 1, leap) <= doy) month++;
	return { year, month, day: doy - monthStart(month, leap) + 1 };
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

export function formatYearLabel(year: number): string {
	if (year > 0) return String(year);
	// Astronomical year 0 is 1 BC, so the year number 0 / -1 maps to 1 BC / 2 BC.
	return `公元前${1 - year}`;
}

export function formatDateLabel(t: number, precision: TimePrecision): string {
	const { year, month, day } = partsFromDecimalYear(t);
	if (precision === 'year') return formatYearLabel(year);
	const head = year > 0 ? String(year) : formatYearLabel(year);
	if (precision === 'month') return `${head}-${pad2(month)}`;
	return `${head}-${pad2(month)}-${pad2(day)}`;
}

interface DateParts {
	year: number;
	month: number;
	day: number;
	precision: TimePrecision;
}

const CJK_DATE = /^([+-]?\d{1,6})\s*年(?:\s*(\d{1,2})\s*月)?(?:\s*(\d{1,2})\s*日)?$/;
const ISO_LIKE = /^([+-]?\d{1,6})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[T\s].*)?$/;
const YEAR_ONLY = /^([+-]?\d{1,4})$/;
const BC_SUFFIX = /^(.*?)\s*(?:bce?|公元前)$/i;
const BC_PREFIX = /^公元前\s*/;

function validParts(year: number, month: number, day: number): DateParts | null {
	if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
	if (month < 1 || month > 12) return null;
	if (day < 1 || day > 31) return null;
	const precision: TimePrecision = day !== 1 ? 'day' : month !== 1 ? 'month' : 'year';
	return { year, month, day, precision };
}

function parseParts(text: string): DateParts | null {
	const cjk = CJK_DATE.exec(text);
	if (cjk) {
		const year = Number(cjk[1]);
		const month = cjk[2] ? Number(cjk[2]) : 1;
		const day = cjk[3] ? Number(cjk[3]) : 1;
		const parts = validParts(year, month, day);
		if (!parts) return null;
		return {
			...parts,
			precision: cjk[3] ? 'day' : cjk[2] ? 'month' : 'year',
		};
	}

	const iso = ISO_LIKE.exec(text);
	if (iso) {
		const parts = validParts(
			Number(iso[1]),
			iso[2] ? Number(iso[2]) : 1,
			iso[3] ? Number(iso[3]) : 1,
		);
		if (parts) return { ...parts, precision: iso[3] ? 'day' : 'month' };
	}

	const yearOnly = YEAR_ONLY.exec(text);
	if (yearOnly) {
		const parts = validParts(Number(yearOnly[1]), 1, 1);
		return parts ? { ...parts, precision: 'year' } : null;
	}

	return null;
}

/** Parses `1785`, `1785-06-14`, `1785/6/14`, `1785年6月14日`, `500 BC`, `公元前500`… */
export function parseDateString(input: string): GanttDate | null {
	let text = input.trim().replace(/^[[(]+/, '').replace(/[\])]+$/, '');
	if (!text) return null;

	let sign = 1;
	if (BC_PREFIX.test(text)) {
		sign = -1;
		text = text.replace(BC_PREFIX, '').trim();
	} else {
		const bc = BC_SUFFIX.exec(text);
		if (bc) {
			sign = -1;
			text = bc[1].trim();
		}
	}

	const parts = parseParts(text);
	if (!parts) return null;

	const year = sign < 0 ? -(Math.abs(parts.year) - 1) : parts.year;
	return {
		t: decimalYear(year, parts.month, parts.day),
		year,
		precision: parts.precision,
		label: formatDateLabel(decimalYear(year, parts.month, parts.day), parts.precision),
	};
}

export function fromDate(date: Date): GanttDate | null {
	if (Number.isNaN(date.getTime())) return null;
	const year = date.getFullYear();
	const month = date.getMonth() + 1;
	const day = date.getDate();
	const t = decimalYear(year, month, day);
	return { t, year, precision: 'day', label: formatDateLabel(t, 'day') };
}

export function fromNumber(value: number): GanttDate | null {
	if (!Number.isFinite(value)) return null;
	if (Math.abs(value) >= 1e11) {
		// Epoch milliseconds (that is what a bare `Date` value looks like).
		return fromDate(new Date(value));
	}
	if (value < -5000 || value > 5000) return null;
	if (Number.isInteger(value)) {
		return { t: value, year: value, precision: 'year', label: formatYearLabel(value) };
	}
	return {
		t: value,
		year: Math.floor(value),
		precision: 'day',
		label: formatDateLabel(value, 'day'),
	};
}

/**
 * Turns anything a Bases property can hold into a {@link GanttDate}.
 *
 * `Value` objects are duck-typed on purpose: the plugin only needs the payload,
 * and this keeps the module importable from plain Node tests.
 */
export function parseDateInput(input: unknown): GanttDate | null {
	if (input === null || input === undefined) return null;
	if (typeof input === 'number') return fromNumber(input);
	if (typeof input === 'string') return parseDateString(input);
	if (input instanceof Date) return fromDate(input);
	if (typeof input !== 'object') return null;

	const obj = input as {
		data?: unknown;
		toDate?: () => Date;
		get?: (index: number) => unknown;
		length?: () => number;
	};

	if (typeof obj.toDate === 'function') {
		try {
			const date = obj.toDate();
			if (date instanceof Date) return fromDate(date);
		} catch {
			/* fall through to the text form */
		}
	}

	// `ListValue`: take the first usable entry.
	if (typeof obj.get === 'function' && typeof obj.length === 'function') {
		try {
			const size = obj.length();
			for (let i = 0; i < size; i++) {
				const parsed = parseDateInput(obj.get(i));
				if (parsed) return parsed;
			}
		} catch {
			/* fall through to the text form */
		}
		return null;
	}

	if (Array.isArray(input)) {
		for (const item of input) {
			const parsed = parseDateInput(item);
			if (parsed) return parsed;
		}
		return null;
	}

	if ('data' in obj && obj.data !== input) {
		const parsed = parseDateInput(obj.data);
		if (parsed) return parsed;
	}

	// `StringValue` / `DateValue` both expose the payload through `toString()`.
	const text = stringify(input);
	if (!text || text === 'null' || text === 'undefined') return null;
	return parseDateString(text);
}

export interface AxisTick {
	/** Decimal year to position the tick at. */
	t: number;
	label: string;
	/** Bigger step — rendered slightly stronger. */
	major: boolean;
}

const YEAR_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
const MONTH_STEPS = [1, 2, 3, 6];
const DAY_STEPS = [1, 2, 5, 10, 15];

/**
 * Picks a "nice" tick step for the current zoom level.
 *
 * The step grows until two labels are at least `minGapPx` apart, so the axis
 * never turns into a wall of overlapping numbers.
 */
export function buildTicks(minT: number, maxT: number, pxPerYear: number, minGapPx = 64): AxisTick[] {
	if (!(maxT > minT) || !(pxPerYear > 0)) return [];
	const span = maxT - minT;
	const minStepYears = minGapPx / Math.max(pxPerYear, 1e-9);

	const ticks: AxisTick[] = [];

	if (span < 6) {
		for (const months of MONTH_STEPS) {
			if (months / 12 >= minStepYears) return monthTicks(minT, maxT, months);
		}
		for (const days of DAY_STEPS) {
			if (days / 365.25 >= minStepYears) return dayTicks(minT, maxT, days);
		}
	}

	let step = YEAR_STEPS[YEAR_STEPS.length - 1];
	for (const candidate of YEAR_STEPS) {
		if (candidate >= minStepYears) {
			step = candidate;
			break;
		}
	}

	const first = Math.ceil(minT / step) * step;
	for (let t = first; t <= maxT + 1e-9; t += step) {
		const index = Math.round(t / step);
		ticks.push({
			t,
			label: formatYearLabel(Math.round(t)),
			major: index % 5 === 0,
		});
	}
	return ticks;
}

function monthTicks(minT: number, maxT: number, stepMonths: number): AxisTick[] {
	const ticks: AxisTick[] = [];
	const start = Math.ceil(minT * 12 - 1e-9);
	const end = Math.floor(maxT * 12 + 1e-9);
	for (let index = start; index <= end; index++) {
		if (((index % stepMonths) + stepMonths) % stepMonths !== 0) continue;
		const year = Math.floor(index / 12);
		const month = (index % 12) + 1;
		ticks.push({
			t: decimalYear(year, month, 1),
			label: `${year > 0 ? year : formatYearLabel(year)}-${pad2(month)}`,
			major: month === 1,
		});
	}
	return ticks;
}

function dayTicks(minT: number, maxT: number, stepDays: number): AxisTick[] {
	const ticks: AxisTick[] = [];
	const startParts = partsFromDecimalYear(minT);
	const endParts = partsFromDecimalYear(maxT);
	const cursor = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day));
	const last = Date.UTC(endParts.year, endParts.month - 1, endParts.day);
	let guard = 0;
	while (cursor.getTime() <= last && guard++ < 4000) {
		const year = cursor.getUTCFullYear();
		const month = cursor.getUTCMonth() + 1;
		const day = cursor.getUTCDate();
		ticks.push({
			t: decimalYear(year, month, day),
			label: `${year}-${pad2(month)}-${pad2(day)}`,
			major: day === 1,
		});
		cursor.setUTCDate(cursor.getUTCDate() + stepDays);
	}
	return ticks;
}

/** Adds a little air around the data range; an empty range still gets 1 year. */
export function padDomain(minT: number, maxT: number, padRatio = 0.02): { minT: number; maxT: number } {
	if (!Number.isFinite(minT) || !Number.isFinite(maxT)) return { minT: 0, maxT: 1 };
	let lo = Math.min(minT, maxT);
	let hi = Math.max(minT, maxT);
	if (hi - lo < 1e-6) {
		// A single point (or a zero-length bar): open a window around it.
		lo -= 0.5;
		hi += 0.5;
	}
	const pad = (hi - lo) * padRatio;
	return { minT: lo - pad, maxT: hi + pad };
}
