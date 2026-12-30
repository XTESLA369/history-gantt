/**
 * Palette handling.
 *
 * The whole point of this module: a gantt chart where every bar is the same
 * shade of purple is unreadable. Bars get a colour per distinct value of a
 * chosen property (or per row), derived from a palette that stays readable on
 * dark *and* light themes.
 */

/** Twelve hues that sit next to each other without clashing. */
export const DEFAULT_PALETTE: string[] = [
	'#4f8df5', // blue
	'#f2994a', // orange
	'#4ec97a', // green
	'#ef5b5b', // red
	'#35c9d8', // cyan
	'#e3c341', // yellow
	'#a78bfa', // violet
	'#f18fc0', // pink
	'#3b82f6', // blue (deeper)
	'#d98324', // amber (deeper)
	'#2dd4bf', // teal
	'#c084fc', // purple
];

const COLOR_TOKEN = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^)]*\)|[a-z]+/gi;

/** Reads a user supplied palette (`#4f8df5, #f2994a …`, newlines allowed). */
export function parsePalette(text: string): string[] {
	const found = (text ?? '').match(COLOR_TOKEN) ?? [];
	const usable = found.filter((token) => isUsableColor(token));
	return usable.length > 0 ? usable : [...DEFAULT_PALETTE];
}

function isUsableColor(token: string): boolean {
	if (token.startsWith('#') || token.startsWith('rgb')) return true;
	// Bare CSS colour keywords (`tomato`) — plain words are rejected.
	return /^(red|blue|green|orange|purple|pink|teal|cyan|yellow|gold|gray|grey|black|white|brown|indigo|violet|lime|maroon|navy|olive|silver|aqua|fuchsia|tomato|coral|crimson|salmon|khaki|plum|orchid|tan|beige|ivory|skyblue|seagreen|steelblue|slategray|turquoise)$/i.test(
		token,
	);
}

/** `key=#rrggbb` per line (or separated by `;`). */
export function parseOverrides(text: string): Record<string, string> {
	const map: Record<string, string> = {};
	for (const rawLine of (text ?? '').split(/[\r\n;]+/)) {
		const line = rawLine.trim();
		if (!line) continue;
		const eq = line.lastIndexOf('=');
		if (eq <= 0) continue;
		const key = line.slice(0, eq).trim();
		const value = line.slice(eq + 1).trim();
		if (!key || !isUsableColor(value)) continue;
		map[key] = value;
	}
	return map;
}

function parseRgb(color: string): [number, number, number] | null {
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
	if (hex) {
		const body = hex[1]!;
		const full =
			body.length === 3
				? body
						.split('')
						.map((c) => c + c)
						.join('')
				: body;
		return [
			parseInt(full.slice(0, 2), 16),
			parseInt(full.slice(2, 4), 16),
			parseInt(full.slice(4, 6), 16),
		];
	}
	const rgb = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
	if (rgb) {
		const parts = rgb[1]!.split(/[,\s/]+/).map((p) => Number.parseFloat(p));
		if (parts.length >= 3 && parts.slice(0, 3).every((n) => Number.isFinite(n))) {
			return [parts[0]!, parts[1]!, parts[2]!];
		}
	}
	return null;
}

/** Same colour with an alpha channel, so markers can be drawn as soft lines. */
export function withAlpha(color: string, alpha: number): string {
	const rgb = parseRgb(color);
	if (!rgb) return color;
	const clamped = Math.min(1, Math.max(0, alpha));
	return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${clamped})`;
}

/** Relative luminance (0 = black, 1 = white). */
export function luminance(color: string): number {
	const rgb = parseRgb(color);
	if (!rgb) return 1;
	const channels = rgb.map((channel) => {
		const value = channel / 255;
		return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/**
 * Text colour for a bar.
 *
 * `0.30` is the luminance where white text drops below a 3:1 contrast ratio, so
 * amber / green / cyan bars get dark glyphs and deep blue / red keep white ones.
 */
export function contrastText(background: string): string {
	return luminance(background) < 0.3 ? '#ffffff' : '#12161f';
}

/**
 * Assigns one colour per key.
 *
 * Keys are sorted before assignment so the same value keeps the same colour no
 * matter how the base is filtered or sorted, and explicit `key=color` overrides
 * win over the palette.
 */
export function buildColorMap(
	keys: Iterable<string>,
	palette: string[] = DEFAULT_PALETTE,
	overrides: Record<string, string> = {},
): Map<string, string> {
	const unique = [...new Set([...keys].filter((key) => key !== ''))].sort(compareKeys);
	const colors = palette.length > 0 ? palette : DEFAULT_PALETTE;
	const map = new Map<string, string>();
	unique.forEach((key, index) => {
		map.set(key, overrides[key] ?? colors[index % colors.length]!);
	});
	return map;
}

function compareKeys(a: string, b: string): number {
	return a.localeCompare(b, 'zh-Hans-CN') || (a < b ? -1 : a > b ? 1 : 0);
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
	const a = (saturation / 100) * Math.min(lightness / 100, 1 - lightness / 100);
	const channel = (n: number): string => {
		const k = (n + hue / 30) % 12;
		const value = lightness / 100 - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
		return Math.round(255 * value)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/**
 * Colours for the "one colour per row" mode.
 *
 * Up to `palette.length` rows the palette is used as-is; beyond that the rows
 * would start repeating, so the hues are spread evenly around the colour wheel
 * instead — 17 rows get 17 different colours.
 */
export function rowPalette(count: number, palette: string[] = DEFAULT_PALETTE): string[] {
	const base = palette.length > 0 ? palette : DEFAULT_PALETTE;
	if (count <= base.length) return base;
	return Array.from({ length: count }, (_, index) =>
		hslToHex((index * 360) / count + 14, 64, 57),
	);
}

/** Colour for a key that is not in the map (rows without the property). */
export const FALLBACK_COLOR = '#7f8c9b';
