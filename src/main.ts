import { Plugin, PluginSettingTab, Setting, type App } from 'obsidian';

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
		if (visible.length === 1) return visible[0]!;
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

const FIELD_SETTINGS: Array<{ key: keyof FieldDefaults; name: string; desc: string }> = [
	{
		key: 'startProperty',
		name: '开始日期属性',
		desc: '条形的起点，例如 note.creatorborn（出生）。',
	},
	{
		key: 'endProperty',
		name: '结束日期属性',
		desc: '条形的终点，例如 note.creatordeath（逝世）。留空则每个条目只画一个点。',
	},
	{
		key: 'markerProperty',
		name: '事件竖线属性',
		desc: '每个日期画一条竖线，例如 note.publishdate（事件发生年）。',
	},
	{
		key: 'labelProperty',
		name: '条上的文字属性',
		desc: '写在条形上的文字，例如 note.creatorname。不再默认使用文件名。',
	},
	{
		key: 'markerLabelProperty',
		name: '事件标签属性',
		desc: '竖线下方的事件名，例如 file.basename（笔记标题）。',
	},
	{
		key: 'colorProperty',
		name: '配色属性',
		desc: '按这个属性的不同取值分配颜色，例如 note.creationtype。',
	},
	{
		key: 'imageProperty',
		name: '缩略图属性',
		desc: '人物头像所在属性，例如 note.image（值为 [[xxx.png]] 也可以）。',
	},
	{
		key: 'tooltipProperty',
		name: '悬停提示附加属性',
		desc: '鼠标悬停时额外显示的一段文字，例如 note.introduction。',
	},
];

class HistoryGanttSettingTab extends PluginSettingTab {
	private readonly plugin: HistoryGanttPlugin;

	constructor(app: App, plugin: HistoryGanttPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl('h2', { text: 'History Gantt' });
		containerEl.createEl('p', {
			text: '在任意 Base 里点击视图切换按钮，选择 “History Gantt” 即可使用。下面的字段只在 Base 的视图设置里留空时作为兜底值。',
		});

		new Setting(containerEl)
			.setName('使用下面的兜底字段')
			.setDesc('Base 的视图选项里没有填写属性时，使用这里配置的属性名。')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.useFallbackDefaults).onChange(async (value) => {
					this.plugin.settings.useFallbackDefaults = value;
					await this.plugin.saveSettings();
				}),
			);

		containerEl.createEl('h3', { text: '兜底属性' });
		for (const field of FIELD_SETTINGS) {
			new Setting(containerEl)
				.setName(field.name)
				.setDesc(field.desc)
				.addText((text) =>
					text
						.setPlaceholder('note.something')
						.setValue(this.plugin.settings.defaults[field.key])
						.onChange(async (value) => {
							this.plugin.settings.defaults[field.key] = value.trim();
							await this.plugin.saveSettings();
						}),
				);
		}

		containerEl.createEl('h3', { text: '配色' });
		new Setting(containerEl)
			.setName('调色板')
			.setDesc('用逗号或换行分隔的颜色列表，按顺序循环使用（十二个左右最好）。')
			.addTextArea((area) => {
				area.inputEl.rows = 3;
				area
					.setPlaceholder('#4f8df5, #f2994a, …')
					.setValue(this.plugin.settings.palette)
					.onChange(async (value) => {
						this.plugin.settings.palette = value;
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName('颜色覆盖')
			.setDesc('每行一条 key=#rrggbb，例如：公式定义=#4f8df5。优先级高于调色板。')
			.addTextArea((area) => {
				area.inputEl.rows = 4;
				area
					.setPlaceholder('公式定义=#4f8df5\n实验发现=#f2994a')
					.setValue(this.plugin.settings.colorOverrides)
					.onChange(async (value) => {
						this.plugin.settings.colorOverrides = value;
						await this.plugin.saveSettings();
					});
			});

		const preview = containerEl.createDiv({ cls: 'history-gantt-settings-preview' });
		const swatches = parsePalette(this.plugin.settings.palette);
		for (const color of swatches.slice(0, 24)) {
			const swatch = preview.createSpan({ cls: 'history-gantt-settings-swatch' });
			swatch.style.background = color;
			swatch.setAttribute('title', color);
		}
	}
}
