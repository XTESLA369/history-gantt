/**
 * View options: the dropdowns / property pickers shown in the Bases view config
 * menu, plus the code that reads them back into a plain config object.
 */

import type { BasesAllOptions, BasesPropertyId, BasesViewConfig } from 'obsidian';

import type { GanttConfig } from './extract.ts';
import type { RenderSettings } from './render.ts';
import type { FieldDefaults } from './settings.ts';

export const VIEW_TYPE = 'history-gantt';

export const LABEL_POSITIONS = ['inside', 'right', 'left'] as const;
export const COLOR_MODES = ['property', 'row', 'none'] as const;
export const SORT_MODES = ['base', 'start', 'end', 'label'] as const;
export const THUMB_PLACEMENTS = ['bar', 'gutter', 'none'] as const;

const LABEL_POSITION_LABELS: Record<string, string> = {
	inside: '条内（放不下时自动移到条外右侧）',
	right: '条外右侧',
	left: '左侧固定列',
};

const COLOR_MODE_LABELS: Record<string, string> = {
	property: '按属性值配色（每类一个颜色）',
	row: '每行一个颜色（按行号轮转）',
	none: '全部单一颜色',
};

const SORT_LABELS: Record<string, string> = {
	base: '跟随 Base 的排序',
	start: '按开始时间',
	end: '按结束时间',
	label: '按标签文字',
};

const THUMB_PLACEMENT_LABELS: Record<string, string> = {
	bar: '条形最左端（头像跟着条形走）',
	gutter: '左侧固定列',
	none: '不显示头像',
};

const THUMB_LABELS: Record<string, string> = {
	'0': '关闭',
	'18': '小 (18px)',
	'24': '中 (24px)',
	'32': '大 (32px)',
};

const ROTATION_LABELS: Record<string, string> = {
	'0': '水平',
	'-30': '斜向上 30°',
	'-45': '斜向上 45°',
	'slanted-60': '斜向上 60°',
	'90': '竖排（向下读）',
};

const ROW_HEIGHT_LABELS: Record<string, string> = {
	'24': '紧凑 (24px)',
	'28': '标准 (28px)',
	'34': '宽松 (34px)',
};

export function buildViewOptions(defaults: FieldDefaults): BasesAllOptions[] {
	return [
		{
			type: 'group',
			displayName: '时间轴',
			items: [
				{
					type: 'property',
					key: 'startDateProperty',
					displayName: '开始日期属性（必填）',
					placeholder: '例如 note.creatorborn',
					default: defaults.startProperty,
				},
				{
					type: 'property',
					key: 'endDateProperty',
					displayName: '结束日期属性',
					placeholder: '例如 note.creatordeath；留空则只画一个点',
					default: defaults.endProperty,
				},
				{
					type: 'property',
					key: 'markerProperty',
					displayName: '事件竖线属性',
					placeholder: '例如 note.publishdate',
					default: defaults.markerProperty,
				},
			],
		},
		{
			type: 'group',
			displayName: '文字',
			items: [
				{
					type: 'property',
					key: 'labelProperty',
					displayName: '条上的文字（属性）',
					placeholder: '例如 note.creatorname',
					default: defaults.labelProperty,
				},
				{
					type: 'text',
					key: 'labelTemplate',
					displayName: '条上的文字（模板，优先于上面的属性）',
					placeholder: '{creatorname} · {publishdate}',
					default: '',
				},
				{
					type: 'dropdown',
					key: 'labelPosition',
					displayName: '文字位置',
					options: LABEL_POSITION_LABELS,
					default: 'inside',
				},
				{
					type: 'property',
					key: 'markerLabelProperty',
					displayName: '事件标签（属性）',
					placeholder: '例如 file.basename',
					default: defaults.markerLabelProperty,
				},
				{
					type: 'text',
					key: 'markerLabelTemplate',
					displayName: '事件标签（模板）',
					placeholder: '{file.basename}',
					default: '',
				},
				{
					type: 'property',
					key: 'tooltipProperty',
					displayName: '悬停提示附加属性',
					placeholder: '例如 note.introduction',
					default: defaults.tooltipProperty,
				},
			],
		},
		{
			type: 'group',
			displayName: '配色',
			items: [
				{
					type: 'property',
					key: 'colorProperty',
					displayName: '配色属性',
					placeholder: '例如 note.creationtype',
					default: defaults.colorProperty,
				},
				{
					type: 'dropdown',
					key: 'colorMode',
					displayName: '配色方式',
					options: COLOR_MODE_LABELS,
					default: 'property',
				},
			],
		},
		{
			type: 'group',
			displayName: '缩略图',
			items: [
				{
					type: 'property',
					key: 'imageProperty',
					displayName: '人物缩略图属性',
					placeholder: '例如 note.image',
					default: defaults.imageProperty,
				},
				{
					type: 'dropdown',
					key: 'thumbPlacement',
					displayName: '缩略图位置',
					options: THUMB_PLACEMENT_LABELS,
					default: 'bar',
				},
				{
					type: 'dropdown',
					key: 'thumbSize',
					displayName: '缩略图大小',
					options: THUMB_LABELS,
					default: '24',
				},
				{
					type: 'property',
					key: 'leftColumnProperty',
					displayName: '左侧列文字属性（可留空）',
					placeholder: '例如 note.creatorname / note.publishdate',
					default: '',
				},
				{
					type: 'text',
					key: 'leftColumnTemplate',
					displayName: '左侧列文字模板（优先于上面的属性）',
					placeholder: '{creatorname} · {publishdate}',
					default: '',
				},
			],
		},
		{
			type: 'group',
			displayName: '事件标签防重叠',
			items: [
				{
					type: 'slider',
					key: 'markerLanes',
					displayName: '标签层数（0 = 只留圆点）',
					default: 3,
					min: 0,
					max: 8,
					step: 1,
				},
				{
					type: 'dropdown',
					key: 'markerRotation',
					displayName: '标签方向',
					options: ROTATION_LABELS,
					default: '90',
				},
				{
					type: 'toggle',
					key: 'showMarkerLines',
					displayName: '显示事件竖线',
					default: true,
				},
			],
		},
		{
			type: 'group',
			displayName: '交互',
			items: [
				{
					type: 'toggle',
					key: 'focusOnHover',
					displayName: '悬停聚焦（其他条形/事件灰显）',
					default: true,
				},
			],
		},
		{
			type: 'group',
			displayName: '版式',
			items: [
				{
					type: 'text',
					key: 'title',
					displayName: '标题',
					placeholder: '例如 电学人物时间线',
					default: '',
				},
				{
					type: 'slider',
					key: 'zoom',
					displayName: '横向缩放（1 = 适应宽度）',
					default: 1,
					min: 0.5,
					max: 8,
					step: 0.25,
				},
				{
					type: 'dropdown',
					key: 'sortOrder',
					displayName: '行排序',
					options: SORT_LABELS,
					default: 'start',
				},
				{
					type: 'dropdown',
					key: 'rowHeight',
					displayName: '行高',
					options: ROW_HEIGHT_LABELS,
					default: '28',
				},
				{
					type: 'toggle',
					key: 'showLegend',
					displayName: '显示配色图例',
					default: true,
				},
			],
		},
	];
}

export interface ResolvedViewConfig {
	config: GanttConfig;
	render: RenderSettings;
}

function asPropertyId(value: unknown): BasesPropertyId | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed.includes('.') ? (trimmed as BasesPropertyId) : null;
}

function readProperty(
	config: BasesViewConfig,
	key: string,
	fallback: string | null,
): BasesPropertyId | null {
	const configured = config.getAsPropertyId(key);
	if (configured) return configured;
	const raw = config.get(key);
	if (raw === '' || raw === null || raw === undefined) return asPropertyId(fallback);
	return asPropertyId(raw) ?? asPropertyId(fallback);
}

function readString(config: BasesViewConfig, key: string, fallback = ''): string {
	const raw = config.get(key);
	return typeof raw === 'string' ? raw : fallback;
}

function readEnum<T extends string>(
	config: BasesViewConfig,
	key: string,
	allowed: readonly T[],
	fallback: T,
): T {
	const raw = config.get(key);
	return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

function toNumber(raw: unknown): number | null {
	if (typeof raw === 'number') return raw;
	if (typeof raw === 'string' && raw.trim() !== '') {
		const parsed = Number.parseFloat(raw);
		return Number.isFinite(parsed) ? parsed : null;
	}
	return null;
}

function readNumber(config: BasesViewConfig, key: string, fallback: number, min: number, max: number): number {
	const value = toNumber(config.get(key));
	if (value === null) return fallback;
	if (!Number.isFinite(value)) return fallback;
	if (!Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, value));
}

function readBoolean(config: BasesViewConfig, key: string, fallback: boolean): boolean {
	const raw = config.get(key);
	if (typeof raw === 'boolean') return raw;
	if (raw === 'true') return true;
	if (raw === 'false') return false;
	return fallback;
}

/** Reads the Bases view config, with optional plugin-level fallbacks. */
export function readViewConfig(
	config: BasesViewConfig,
	defaults: FieldDefaults,
	useFallbacks: boolean,
): ResolvedViewConfig {
	const fallback = (value: string): string | null => (useFallbacks ? value : null);

	const rotationRaw = config.get('markerRotation');
	const rotationValue = rotationRaw === 'slanted-60' ? -60 : (toNumber(rotationRaw) ?? 90);

	return {
		config: {
			startProperty: readProperty(config, 'startDateProperty', fallback(defaults.startProperty)),
			endProperty: readProperty(config, 'endDateProperty', fallback(defaults.endProperty)),
			markerProperty: readProperty(config, 'markerProperty', fallback(defaults.markerProperty)),
			labelProperty: readProperty(config, 'labelProperty', fallback(defaults.labelProperty)),
			labelTemplate: readString(config, 'labelTemplate'),
			markerLabelProperty: readProperty(
				config,
				'markerLabelProperty',
				fallback(defaults.markerLabelProperty),
			),
			markerLabelTemplate: readString(config, 'markerLabelTemplate'),
			colorProperty: readProperty(config, 'colorProperty', fallback(defaults.colorProperty)),
			colorMode: readEnum(config, 'colorMode', COLOR_MODES, 'property'),
			imageProperty: readProperty(config, 'imageProperty', fallback(defaults.imageProperty)),
			tooltipProperty: readProperty(config, 'tooltipProperty', fallback(defaults.tooltipProperty)),
			leftColumnProperty: readProperty(config, 'leftColumnProperty', null),
			leftColumnTemplate: readString(config, 'leftColumnTemplate'),
			sort: readEnum(config, 'sortOrder', SORT_MODES, 'start'),
		},
		render: {
			title: readString(config, 'title'),
			showLegend: readBoolean(config, 'showLegend', true),
			showMarkerLines: readBoolean(config, 'showMarkerLines', true),
			markerLanes: readNumber(config, 'markerLanes', 3, 0, 8),
			markerRotation: Number.isFinite(rotationValue) ? rotationValue : 90,
			focusOnHover: readBoolean(config, 'focusOnHover', true),
			zoom: readNumber(config, 'zoom', 1, 0.5, 8),
			labelPosition: readEnum(config, 'labelPosition', LABEL_POSITIONS, 'inside'),
			thumbPlacement: readEnum(config, 'thumbPlacement', THUMB_PLACEMENTS, 'bar'),
			thumbSize: readNumber(config, 'thumbSize', 24, 0, 48),
			rowHeight: readNumber(config, 'rowHeight', 28, 20, 48),
			fontSize: 12,
		},
	};
}
