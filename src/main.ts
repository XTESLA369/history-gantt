import { Plugin, PluginSettingTab, Setting, type App, type SettingDefinitionItem } from 'obsidian';

import { parsePalette } from './colors.ts';
import { buildViewOptions, VIEW_TYPE } from './options.ts';
import { DEFAULT_SETTINGS, type FieldDefaults, type HistoryGanttSettings } from './settings.ts';
import { HistoryGanttView } from './view.ts';

export default class HistoryGanttPlugin extends Plugin {
	settings: HistoryGanttSettings = { ...DEFAULT_SETTINGS, defaults: { ...DEFAULT_SETTINGS.defaults } };

	private readonly views = new Set<HistoryGanttView>();

	async onload(): Promise<void> {
		await this.loadSettings();

		this.registerHoverLinkSource(VIEW_TYPE, { display: 'History Gantt', defaultMod: true });

		this.registerBasesView(VIEW_TYPE, {
			name: 'History Gantt',
			icon: 'square-chart-gantt',
			factory: (controller, containerEl) => new HistoryGanttView(controller, containerEl, this),
			options: () => buildViewOptions(this.settings.defaults),
		});

		this.addCommand({
			id: 'zoom-in',
			name: '放大时间轴（横向）',
			checkCallback: (checking) => {
				const view = this.activeView();
				if (!view) return false;
				if (!checking) view.zoomBy(1);
				return true;
			},
		});

		this.addCommand({
			id: 'zoom-out',
			name: '缩小时间轴（横向）',
			checkCallback: (checking) => {
				const view = this.activeView();
				if (!view) return false;
				if (!checking) view.zoomBy(-1);
				return true;
			},
		});

		this.addCommand({
			id: 'zoom-fit',
			name: '时间轴适应宽度（100%）',
			checkCallback: (checking) => {
				const view = this.activeView();
				if (!view) return false;
				if (!checking) view.zoomFit();
				return true;
			},
		});

		this.addSettingTab(new HistoryGanttSettingTab(this.app, this));
	}

	/** Called by each view as it is created, so the commands know where to act. */
	trackView(view: HistoryGanttView): void {
		this.views.add(view);
		view.register(() => {
			this.views.delete(view);
		});
	}

	private activeView(): HistoryGanttView | null {
		const views = [...this.views];
		if (views.length === 0) return null;
		const focused = views.find((view) => view.hasFocus());
		if (focused) return focused;
		const visible = views.filter((view) => view.isVisible);
		if (visible.length === 1) return visible[0];
		return visible.at(-1) ?? views.at(-1) ?? null;
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<HistoryGanttSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...stored,
			defaults: { ...DEFAULT_SETTINGS.defaults, ...(stored?.defaults ?? {}) },
		};
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

const FIELD_SETTINGS: Array<{ key: keyof FieldDefaults; name: string; desc: string; aliases: string[] }> = [
	{
		key: 'startProperty',
		name: '开始日期属性',
		desc: '条形的起点，例如 note.creatorborn（出生）。',
		aliases: ['start', 'born', 'begin', '开始', '出生'],
	},
	{
		key: 'endProperty',
		name: '结束日期属性',
		desc: '条形的终点，例如 note.creatordeath（逝世）。留空则每个条目只画一个点。',
		aliases: ['end', 'death', 'due', '结束', '逝世'],
	},
	{
		key: 'markerProperty',
		name: '事件竖线属性',
		desc: '每个日期画一条竖线，例如 note.publishdate（事件发生年）。',
		aliases: ['marker', 'event', 'vertical', '事件', '竖线'],
	},
	{
		key: 'labelProperty',
		name: '条上的文字属性',
		desc: '写在条形上的文字，例如 note.creatorname。不再默认使用文件名。',
		aliases: ['label', 'title', 'text', '文字', '标签'],
	},
	{
		key: 'markerLabelProperty',
		name: '事件标签属性',
		desc: '竖线下方的事件名，例如 file.basename（笔记标题）。',
		aliases: ['marker label', 'event name', '事件名', '事件标签'],
	},
	{
		key: 'colorProperty',
		name: '配色属性',
		desc: '按这个属性的不同取值分配颜色，例如 note.creationtype。',
		aliases: ['color', 'colour', 'colorby', '配色', '颜色'],
	},
	{
		key: 'imageProperty',
		name: '缩略图属性',
		desc: '人物头像所在属性，例如 note.image（值为 [[xxx.png]] 也可以）。',
		aliases: ['image', 'portrait', 'thumbnail', '头像', '缩略图'],
	},
	{
		key: 'tooltipProperty',
		name: '悬停提示附加属性',
		desc: '鼠标悬停时额外显示的一段文字，例如 note.introduction。',
		aliases: ['tooltip', 'hover', '提示', '悬停'],
	},
];

class HistoryGanttSettingTab extends PluginSettingTab {
	private readonly plugin: HistoryGanttPlugin;

	constructor(app: App, plugin: HistoryGanttPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/**
	 * Declarative settings (Obsidian 1.13+): Obsidian renders these itself and
	 * indexes them in the settings search.
	 */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: '兜底属性',
				items: [
					{
						name: '使用下面的兜底字段',
						desc: '在任意 Base 里点视图切换按钮、选择 “History Gantt” 即可使用。这里配置的属性名只在 Base 的视图选项留空时生效。',
						aliases: ['history gantt', 'fallback', 'default', '兜底', '默认'],
						control: {
							type: 'toggle',
							key: 'useFallbackDefaults',
							defaultValue: DEFAULT_SETTINGS.useFallbackDefaults,
						},
					},
					...FIELD_SETTINGS.map((field) => ({
						name: field.name,
						desc: field.desc,
						aliases: field.aliases,
						control: {
							type: 'text' as const,
							key: field.key,
							placeholder: 'note.something',
							defaultValue: DEFAULT_SETTINGS.defaults[field.key],
							validate: (value: string): string | void => {
								const trimmed = value.trim();
								if (trimmed && !trimmed.includes('.')) {
									return '属性名要带前缀，例如 note.creatorborn';
								}
							},
						},
					})),
				],
			},
			{
				type: 'group',
				heading: '配色',
				items: [
					{
						name: '调色板',
						desc: '用逗号或换行分隔的颜色列表，按顺序循环使用（十二个左右最好）。',
						aliases: ['palette', 'colors', '调色板', '颜色'],
						control: {
							type: 'textarea',
							key: 'palette',
							rows: 3,
							placeholder: '#4f8df5, #f2994a, …',
							defaultValue: DEFAULT_SETTINGS.palette,
						},
					},
					{
						name: '颜色覆盖',
						desc: '每行一条 key=#rrggbb，优先级高于调色板：想让某个取值固定成某个颜色，就在这里写死一行。',
						aliases: ['override', 'color overrides', '颜色覆盖'],
						control: {
							type: 'textarea',
							key: 'colorOverrides',
							rows: 4,
							placeholder: '已完成=#4f8df5\n进行中=#f2994a',
							defaultValue: DEFAULT_SETTINGS.colorOverrides,
						},
					},
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		const settings = this.plugin.settings;
		if (key === 'useFallbackDefaults') return settings.useFallbackDefaults;
		if (key === 'palette') return settings.palette;
		if (key === 'colorOverrides') return settings.colorOverrides;
		if (key in settings.defaults) return settings.defaults[key as keyof FieldDefaults];
		return undefined;
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		const settings = this.plugin.settings;
		if (key === 'useFallbackDefaults') {
			settings.useFallbackDefaults = value === true;
		} else if (key === 'palette' || key === 'colorOverrides') {
			if (typeof value === 'string') settings[key] = value;
		} else if (key in settings.defaults) {
			settings.defaults[key as keyof FieldDefaults] = typeof value === 'string' ? value.trim() : '';
		} else {
			return;
		}
		await this.plugin.saveSettings();
	}

	/** Fallback for Obsidian < 1.13, which knows nothing about the definitions above. */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName('兜底属性').setHeading();
		containerEl.createEl('p', {
			text: '在任意 Base 里点击视图切换按钮，选择 “History Gantt” 即可使用。下面的字段只在 Base 的视图设置里留空时作为兜底值。',
		});

		new Setting(containerEl)
			.setName('使用下面的兜底字段')
			.setDesc('Base 的视图选项里没有填写属性时，使用这里配置的属性名。')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.useFallbackDefaults).onChange(async (value) => {
					await this.setControlValue('useFallbackDefaults', value);
				}),
			);

		for (const field of FIELD_SETTINGS) {
			new Setting(containerEl)
				.setName(field.name)
				.setDesc(field.desc)
				.addText((text) =>
					text
						.setPlaceholder('note.something')
						.setValue(this.plugin.settings.defaults[field.key])
						.onChange(async (value) => {
							await this.setControlValue(field.key, value);
						}),
				);
		}

		new Setting(containerEl).setName('配色').setHeading();

		new Setting(containerEl)
			.setName('调色板')
			.setDesc('用逗号或换行分隔的颜色列表，按顺序循环使用（十二个左右最好）。')
			.addTextArea((area) => {
				area.inputEl.rows = 3;
				area
					.setPlaceholder('#4f8df5, #f2994a, …')
					.setValue(this.plugin.settings.palette)
					.onChange(async (value) => {
						await this.setControlValue('palette', value);
					});
			});

		new Setting(containerEl)
			.setName('颜色覆盖')
			.setDesc('每行一条 key=#rrggbb，优先级高于调色板：想让某个取值固定成某个颜色，就在这里写死一行。')
			.addTextArea((area) => {
				area.inputEl.rows = 4;
				area
					.setPlaceholder('已完成=#4f8df5\n进行中=#f2994a')
					.setValue(this.plugin.settings.colorOverrides)
					.onChange(async (value) => {
						await this.setControlValue('colorOverrides', value);
					});
			});

		const preview = containerEl.createDiv({ cls: 'history-gantt-settings-preview' });
		for (const color of parsePalette(this.plugin.settings.palette).slice(0, 24)) {
			const swatch = preview.createSpan({ cls: 'history-gantt-settings-swatch' });
			swatch.style.background = color;
			swatch.setAttribute('title', color);
		}
	}
}
