/**
 * The Bases view itself: pull the query result, hand it to the extractor, draw
 * it, and wire up clicks / hover previews.
 */

import { BasesView, TFile, type QueryController } from 'obsidian';

import { parseOverrides, parsePalette } from './colors.ts';
import { extractGanttData, valueToText, type EntryLike } from './extract.ts';
import { readViewConfig, VIEW_TYPE } from './options.ts';
import { renderHistoryGantt } from './render.ts';
import type HistoryGanttPlugin from './main.ts';

export class HistoryGanttView extends BasesView {
	type = VIEW_TYPE;

	private readonly containerEl: HTMLElement;
	private readonly plugin: HistoryGanttPlugin;
	private resizeObserver: ResizeObserver | null = null;
	private lastWidth = 0;
	private renderQueued = false;

	constructor(controller: QueryController, containerEl: HTMLElement, plugin: HistoryGanttPlugin) {
		super(controller);
		this.containerEl = containerEl;
		this.plugin = plugin;
		this.containerEl.addClass('history-gantt-view');
		this.observeSize();
		this.register(() => {
			this.resizeObserver?.disconnect();
			this.resizeObserver = null;
		});
	}

	onDataUpdated(): void {
		this.scheduleRender();
	}

	private scheduleRender(): void {
		if (this.renderQueued) return;
		this.renderQueued = true;
		const run = (): void => {
			this.renderQueued = false;
			this.render();
		};
		if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
		else window.setTimeout(run, 0);
	}

	private render(): void {
		if (!this.data) return;

		const settings = this.plugin.settings;
		const resolved = readViewConfig(this.config, settings.defaults, settings.useFallbackDefaults);

		const groups = this.data.groupedData.map((group) => ({
			label: group.hasKey() ? valueToText(group.key).trim() || null : null,
			entries: group.entries as unknown as EntryLike[],
		}));

		const data = extractGanttData({
			config: resolved.config,
			groups,
			palette: parsePalette(settings.palette),
			overrides: parseOverrides(settings.colorOverrides),
			resolveImage: (linkText, sourcePath) => this.resolveImagePath(linkText, sourcePath),
		});

		const width = this.containerEl.clientWidth || 900;
		this.lastWidth = width;

		renderHistoryGantt(this.containerEl, {
			data,
			settings: resolved.render,
			availablePx: width,
			resolveImageUrl: (path) => this.resolveImageUrl(path),
			onOpenFile: (path, newTab) => {
				void this.app.workspace.openLinkText(path, '', newTab);
			},
			onHoverFile: (event, target, path) => this.triggerHover(event, target, path),
			onZoomChange: (zoom) => this.setZoom(zoom),
		});
	}

	/** Zoom buttons write straight into the Base's view config, so it sticks. */
	private setZoom(zoom: number): void {
		this.config.set('zoom', zoom);
		this.scheduleRender();
	}

	private resolveImagePath(linkText: string, sourcePath: string): string | null {
		const file = this.app.metadataCache.getFirstLinkpathDest(linkText, sourcePath);
		return file ? file.path : null;
	}

	private resolveImageUrl(path: string): string | null {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return null;
		try {
			return this.app.vault.adapter.getResourcePath(file.path);
		} catch {
			return null;
		}
	}

	private triggerHover(event: MouseEvent, target: HTMLElement, path: string): void {
		this.app.workspace.trigger('hover-link', {
			event,
			source: VIEW_TYPE,
			hoverParent: this,
			targetEl: target,
			linktext: path,
		});
	}

	private observeSize(): void {
		if (typeof ResizeObserver === 'undefined') return;
		let timer: number | null = null;
		const observer = new ResizeObserver((entries) => {
			const width = entries[0]?.contentRect.width ?? this.containerEl.clientWidth;
			if (Math.abs(width - this.lastWidth) < 8) return;
			this.lastWidth = width;
			if (timer !== null) window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				timer = null;
				this.scheduleRender();
			}, 80);
		});
		observer.observe(this.containerEl);
		this.resizeObserver = observer;
		this.register(() => {
			if (timer !== null) window.clearTimeout(timer);
		});
	}
}
