import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FALLBACK_COLOR } from '../src/colors.ts';
import {
	extractGanttData,
	normalizeLinkText,
	resolveTemplate,
	valueToText,
	type EntryLike,
	type GanttConfig,
} from '../src/extract.ts';

/** Mimics a Bases `Value`: a payload plus `toString()` (dates render as ISO). */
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

/** Mimics a `BasesEntry` with frontmatter. */
function entry(path: string, frontmatter: Record<string, unknown>): EntryLike {
	const basename = path.split('/').pop()!.replace(/\.md$/, '');
	return {
		file: { path, basename, name: `${basename}.md`, extension: 'md' },
		getValue: (propertyId) => {
			if (propertyId === 'file.name') return value(`${basename}.md`);
			if (propertyId === 'file.basename') return value(basename);
			if (propertyId === 'file.path') return value(path);
			if (!propertyId.startsWith('note.')) return null;
			const key = propertyId.slice('note.'.length);
			return key in frontmatter ? value(frontmatter[key]) : null;
		},
	};
}

const FOLDER = 'Physics/notes';

/**
 * The real shape of the vault's note frontmatter: `publishdate` is a string
 * year, `creatorborn` / `creatordeath` are YAML dates, `image` is a wikilink.
 */
const VAULT_NOTES: EntryLike[] = [
	entry(`${FOLDER}/富兰克林风筝.md`, {
		image: '[[🇺🇸富兰克林Franklin（1706年1月17日—1790年4月17日，享年84岁）.png]]',
		publishdate: '1752',
		creationtype: ['实验发现'],
		creatorborn: new Date(1706, 0, 17),
		creatordeath: new Date(1790, 3, 17),
		creatorname: '富兰克林',
		introduction: '风筝引雷实验',
	}),
	entry(`${FOLDER}/库仑定律.md`, {
		image: '[[🇫🇷Coulomb库仑（1736年6月14日—1806年8月23日，享年70岁）.png]]',
		publishdate: '1785',
		creationtype: ['公式定义'],
		creatorborn: new Date(1736, 5, 14),
		creatordeath: new Date(1806, 7, 23),
		creatorname: '库仑',
		introduction: 'F=k(q1q2)/r^2',
	}),
	entry(`${FOLDER}/高斯.md`, {
		creatorborn: new Date(1800, 0, 1),
		creatordeath: new Date(1840, 0, 1),
		creatorname: '高斯',
	}),
	// `creatorname: 无` with no dates at all → contributes nothing, must not crash.
	entry(`${FOLDER}/磁感应强度公式.md`, {
		image: '无',
		creatorname: '无',
		creationtype: ['公式定义'],
	}),
];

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

const RESOLVE = (linkText: string): string => `pics/${linkText}`;

test('bar labels come from the frontmatter property, not the file name', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});

	assert.equal(data.rows.length, 3, 'the note without a start date is skipped');
	assert.deepEqual(
		data.rows.map((row) => row.title),
		['富兰克林', '库仑', '高斯'],
	);
	// The old mermaid view showed `库仑定律.md` here — that is exactly what we fixed.
	assert.ok(!data.rows.some((row) => row.title.includes('库仑定律')));
	assert.deepEqual(
		data.rows.map((row) => row.path.split('/').pop()),
		['富兰克林风筝.md', '库仑定律.md', '高斯.md'],
	);
});

test('bars span birth → death and event markers come from publishdate', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});

	const coulomb = data.rows.find((row) => row.title === '库仑')!;
	assert.equal(coulomb.startLabel, '1736-06-14');
	assert.equal(coulomb.endLabel, '1806-08-23');
	assert.equal(coulomb.point, false);
	assert.ok(coulomb.startT > 1736.4 && coulomb.startT < 1736.5);
	assert.ok(coulomb.endT > 1806.6 && coulomb.endT < 1806.7);

	// Only two of the notes carry `publishdate`.
	assert.deepEqual(
		data.markers.map((marker) => marker.label),
		['富兰克林风筝', '库仑定律'],
		'marker labels are the note titles here',
	);
	assert.deepEqual(
		data.markers.map((marker) => marker.dateLabel),
		['1752', '1785'],
	);
	assert.ok(data.markers.every((marker) => Math.abs(marker.t - Math.round(marker.t)) < 1e-9));
});

test('rows are coloured per creationtype value, untyped rows fall back', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});

	const franklin = data.rows.find((row) => row.title === '富兰克林')!;
	const coulomb = data.rows.find((row) => row.title === '库仑')!;
	const gauss = data.rows.find((row) => row.title === '高斯')!;

	assert.notEqual(franklin.color, coulomb.color, 'different creationtype → different colour');
	assert.equal(gauss.color, FALLBACK_COLOR, 'a note without the property gets the neutral colour');
	assert.ok([franklin.color, coulomb.color].every((color) => /^#[0-9a-f]{6}$/i.test(color)));
	assert.deepEqual(
		data.legend.map((item) => item.key).sort(),
		['实验发现', '公式定义'].sort(),
	);
	// The marker for 库仑定律 shares its note's colour.
	assert.equal(data.markers.find((marker) => marker.label === '库仑定律')!.color, coulomb.color);
});

test('portraits are resolved from the image property', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	const coulomb = data.rows.find((row) => row.title === '库仑')!;
	assert.equal(coulomb.imageLink, '🇫🇷Coulomb库仑（1736年6月14日—1806年8月23日，享年70岁）.png');
	assert.equal(coulomb.imagePath, `pics/🇫🇷Coulomb库仑（1736年6月14日—1806年8月23日，享年70岁）.png`);
	const gauss = data.rows.find((row) => row.title === '高斯')!;
	assert.equal(gauss.imagePath, null, 'no image property → no thumbnail, no crash');
});

test('tooltips carry the label, the dates, the extra property and the path', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	const coulomb = data.rows.find((row) => row.title === '库仑')!;
	const lines = coulomb.tooltip.split('\n');
	assert.equal(lines[0], '库仑');
	assert.equal(lines[1], '1736-06-14 – 1806-08-23');
	assert.ok(lines.includes('F=k(q1q2)/r^2'));
	assert.ok(lines.at(-1)!.endsWith('库仑定律.md'));
});

test('a label template can combine several properties', () => {
	const data = extractGanttData({
		config: { ...CONFIG, labelTemplate: '{creatorname} · {publishdate}' },
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	assert.deepEqual(
		data.rows.map((row) => row.title),
		['富兰克林 · 1752', '库仑 · 1785', '高斯'],
		'a placeholder without a value also drops its separator',
	);
});

test('templates drop dangling separators but keep real values intact', () => {
	const gauss = entry('x/高斯.md', { creatorname: '高斯' });
	assert.equal(resolveTemplate('{creatorname} · {publishdate}', gauss), '高斯');
	assert.equal(resolveTemplate('{publishdate} · {creatorname}', gauss), '高斯');
	assert.equal(resolveTemplate('{creatorname} — {publishdate} — {creatordeath}', gauss), '高斯');
	assert.equal(resolveTemplate('{creatorname} · {creatorname}', gauss), '高斯 · 高斯');
	assert.equal(resolveTemplate('   ', gauss), '');
	// Values are never rewritten, only the template glue around them.
	assert.equal(resolveTemplate('{creatorname}', entry('y/a.md', { creatorname: 'F=k(q1q2)/r^2' })), 'F=k(q1q2)/r^2');
	assert.equal(resolveTemplate('{file.basename}', entry('y/库仑定律.md', {})), '库仑定律');
});

test('missing end values and reversed dates degrade to points', () => {
	const withoutEnd = extractGanttData({
		config: { ...CONFIG, endProperty: null, markerProperty: null },
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	assert.ok(withoutEnd.rows.every((row) => row.point));
	assert.equal(withoutEnd.markers.length, 0);
	assert.equal(withoutEnd.rows[0]!.subtitle, '1706-01-17');

	const reversed = extractGanttData({
		config: CONFIG,
		groups: [
			{
				label: null,
				entries: [
					entry('a.md', {
						creatorborn: new Date(1900, 0, 1),
						creatordeath: new Date(1800, 0, 1),
						creatorname: '笔误',
					}),
				],
			},
		],
	});
	assert.equal(reversed.rows[0]!.point, true, 'death before birth draws a point instead of a negative bar');
});

test('colorMode row gives every row its own colour', () => {
	const data = extractGanttData({
		config: { ...CONFIG, colorMode: 'row' },
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	const colors = data.rows.map((row) => row.color);
	assert.equal(new Set(colors).size, colors.length);

	// A marker inherits the colour of the row it belongs to.
	const coulomb = data.rows.find((row) => row.title === '库仑')!;
	const coulombMarker = data.markers.find((marker) => marker.label === '库仑定律')!;
	assert.equal(coulombMarker.color, coulomb.color);
	assert.notEqual(coulombMarker.color, FALLBACK_COLOR);
});

test('the left column can show any frontmatter property', () => {
	const byProperty = extractGanttData({
		config: { ...CONFIG, leftColumnProperty: 'note.publishdate' },
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	assert.deepEqual(
		byProperty.rows.map((row) => row.leftText),
		['1752', '1785', ''],
		'a note without the property simply has no left text',
	);

	const byTemplate = extractGanttData({
		config: { ...CONFIG, leftColumnTemplate: '{creatorname} · {creatordeath}' },
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	assert.deepEqual(
		byTemplate.rows.map((row) => row.leftText),
		['富兰克林 · 1790-04-17', '库仑 · 1806-08-23', '高斯 · 1840-01-01'],
	);

	// The template wins over the property, and neither leaks the file name.
	const both = extractGanttData({
		config: {
			...CONFIG,
			leftColumnProperty: 'note.publishdate',
			leftColumnTemplate: '{file.basename}',
		},
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	assert.equal(both.rows[0]!.leftText, '富兰克林风筝');
});

test('entries without a start date are reported, not silently dropped', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [{ label: null, entries: VAULT_NOTES }],
		resolveImage: RESOLVE,
	});
	assert.ok(data.warnings.some((warning) => warning.includes('没有「开始属性」')));
});

test('an unparsable date is reported as a warning', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [
			{
				label: null,
				entries: [entry('bad.md', { creatorborn: '很久以前', creatorname: '某人' })],
			},
		],
	});
	assert.ok(data.warnings.some((warning) => warning.includes('无法解析')));
	assert.equal(data.rows.length, 0);
});

test('group labels are carried into the rows', () => {
	const data = extractGanttData({
		config: CONFIG,
		groups: [
			{ label: '实验发现', entries: [VAULT_NOTES[0]!] },
			{ label: '公式定义', entries: [VAULT_NOTES[1]!] },
		],
		resolveImage: RESOLVE,
	});
	assert.deepEqual(
		data.rows.map((row) => row.groupLabel),
		['实验发现', '公式定义'],
	);
});

test('valueToText / normalizeLinkText / resolveTemplate helpers', () => {
	assert.equal(valueToText(null), '');
	assert.equal(valueToText('无'), '无');
	assert.equal(valueToText(['a', 'b']), 'a, b');
	assert.equal(valueToText(value('1785')), '1785');
	assert.equal(valueToText({ length: () => 1, get: () => value('x') }), 'x');

	assert.equal(normalizeLinkText('[[pics/a.png|alt]]'), 'pics/a.png');
	assert.equal(normalizeLinkText('![[a.png]]'), 'a.png');
	assert.equal(normalizeLinkText('无'), '');
	assert.equal(normalizeLinkText(''), '');

	const note = entry('x/库仑定律.md', { creatorname: '库仑', creatorborn: new Date(1736, 5, 14) });
	assert.equal(resolveTemplate('{file.basename}', note), '库仑定律');
	assert.equal(resolveTemplate('{{note.creatorname}}', note), '库仑');
	assert.equal(resolveTemplate('{creatorname}', note), '库仑');
	assert.equal(resolveTemplate('{creatorborn}', note), '1736-06-14');
	assert.equal(resolveTemplate('{不存在的属性}', note), '');
	assert.equal(resolveTemplate('库仑', note), '库仑');
});
