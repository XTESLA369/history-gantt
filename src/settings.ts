import { DEFAULT_PALETTE } from './colors.ts';

/**
 * Property ids the view falls back to when the Base itself has no value for an
 * option. They are deliberately the field names used by history / person notes
 * (`creatorname`, `creatorborn`, `creatordeath`, `publishdate`, `image`), which
 * is what makes the view useful the moment you switch to it.
 */
export interface FieldDefaults {
	startProperty: string;
	endProperty: string;
	markerProperty: string;
	labelProperty: string;
	markerLabelProperty: string;
	colorProperty: string;
	imageProperty: string;
	tooltipProperty: string;
}

export interface HistoryGanttSettings {
	/** Use {@link FieldDefaults} for options the Base leaves empty. */
	useFallbackDefaults: boolean;
	defaults: FieldDefaults;
	/** Comma / newline separated colours. */
	palette: string;
	/** `key=#rrggbb` per line, e.g. `公式定义=#4f8df5`. */
	colorOverrides: string;
}

export const DEFAULT_FIELD_DEFAULTS: FieldDefaults = {
	startProperty: 'note.creatorborn',
	endProperty: 'note.creatordeath',
	markerProperty: 'note.publishdate',
	labelProperty: 'note.creatorname',
	markerLabelProperty: 'file.basename',
	colorProperty: 'note.creationtype',
	imageProperty: 'note.image',
	tooltipProperty: 'note.introduction',
};

export const DEFAULT_SETTINGS: HistoryGanttSettings = {
	useFallbackDefaults: true,
	defaults: { ...DEFAULT_FIELD_DEFAULTS },
	palette: DEFAULT_PALETTE.join(', '),
	colorOverrides: '',
};
