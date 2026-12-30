# History Gantt

![History Gantt](cover.png)

**English** | [简体中文](README.zh.md)

A **Bases view** for Obsidian that draws a history timeline: lifespans as bars, dated events
as vertical markers, portraits as thumbnails. It is a custom Bases view type — on the same
footing as Mermaid Base Views — but instead of generating Mermaid text it draws its own DOM,
which is what makes the following possible:

| | Mermaid Base Views' gantt | History Gantt |
| --- | --- | --- |
| Bar labels | always the file name plus the visible columns | any frontmatter property, or a `{creatorname} · {publishdate}` template |
| Event marker labels | all on a single row — a smear as soon as events are close together | packed into lanes, slanted or vertical; whatever does not fit folds into a `+n` hint |
| Portraits | a small icon inside the bar | a thumbnail taken from an `image` property, either inside the bar or in a left column |
| Colours | Mermaid's `active` / `done` / `crit` classes, which in practice means one colour | one colour per property value (or per row), plus a legend and `key=#rrggbb` overrides |
| Clicking | Mermaid link patching | bars, portraits, markers and labels all open their note; Ctrl/⌘-click opens a new tab, hovering shows the page preview |

## Screenshots

Default layout: portraits sit at the left end of each bar, event labels hang below the axis
and stack only where they really overlap, colours follow a property value.

![Default layout](preview/shotA.png)

Hover focus: point at one entry and everything else fades to grey — the bar, portrait and
event marker of the same note stay lit.

![Hover focus](preview/shotI.png)

One colour per row, with a frontmatter property (`formula.creatorage`, the age at death) in
the left column.

![One colour per row](preview/shotJ.png)

All twelve layouts (`#A`–`#L`) are described under [Preview page](#preview-page).

## Install

**Manual (always works):** download `main.js`, `manifest.json` and `styles.css` from the
latest release and drop them into `<your vault>/.obsidian/plugins/history-gantt/`, then enable
the plugin under Settings → Community plugins.

**Or with the script** (it runs `npm run build` first, then copies):

```bash
git clone https://github.com/XTESLA369/history-gantt.git
cd history-gantt
bash install.sh "/path/to/Your Vault"
```

The script copies the three files into `<vault>/.obsidian/plugins/history-gantt/` and adds the
plugin to `community-plugins.json`. Afterwards run the command palette → *Reload app without
saving* (or just restart Obsidian).

Requirements: Obsidian **1.10.0 or newer** (the custom Bases view API) and the **Bases** core
plugin enabled.

## Usage

1. Open any `.base` file.
2. Pick **History Gantt** from the view switcher in the toolbar.
3. Open the view settings (the configure button in the toolbar) and choose your properties.
4. Anything left empty falls back to the defaults from Settings → History Gantt.

### View options

| Group | Option | Notes |
| --- | --- | --- |
| Timeline | Start date property | Where the bar begins, e.g. `note.creatorborn` |
| | End date property | Where the bar ends, e.g. `note.creatordeath`. Leave empty to draw a single dot |
| | Event marker property | Draws one vertical line per date, e.g. `note.publishdate` |
| Labels | Bar label (property) | **This is the one that replaces the file name**, e.g. `note.creatorname` |
| | Bar label (template) | `{creatorname} · {publishdate}`. Supports `{note.x}`, `{file.basename}`, `{formula.x}` and wins over the property above |
| | Label position | Inside the bar (default, moves outside when it does not fit) / right of the bar / fixed left column |
| | Event label (property / template) | The text under each vertical line; defaults to `file.basename` (the note title) |
| | Tooltip property | Extra text shown on hover, e.g. `note.introduction` |
| Colours | Colour property | Colours follow its distinct values, e.g. `note.creationtype` |
| | Colour mode | Per property value / one colour per row / single colour |
| Portraits | Portrait property | e.g. `note.image`; the value may be `[[portrait.png]]` or `portrait.png` |
| | **Portrait placement** | **Left end of the bar** (default, the portrait travels with the bar) / left column / no portraits |
| | Portrait size | 18 / 24 / 32 px |
| | **Left column property** | Show any frontmatter property in the left column, e.g. `note.publishdate`. Leave empty for no column |
| | Left column template | `{creatorname} · {publishdate}` — wins over the property, and a placeholder without a value takes its separator with it |
| Event label overlap | Label lanes | 0–8; `0` keeps the dots only. Labels are packed in 2D, so a short label is never pushed down by a long one in the same band |
| | Label orientation | Horizontal / slanted 30° · 45° · 60° / vertical (reads downwards) |
| | Show marker lines | On / off |
| Interaction | **Hover focus** | On by default. Hovering a bar, portrait or marker fades every other entry to grey, leaving the hovered note (bar, portrait, marker) in colour |
| Layout | **Horizontal zoom** | 0.5–8×, `1` = fit the width. On a cramped timeline this spreads the events sideways (the chart scrolls) so labels need fewer lanes |
| | Title, row order, row height, colour legend | |

### Recommended `.base` snippet

Paste this into the `views:` list of a `.base` file (note **`type: history-gantt`**):

```yaml
views:
  - type: history-gantt
    name: History Gantt
    startDateProperty: note.creatorborn
    endDateProperty: note.creatordeath
    markerProperty: note.publishdate
    labelProperty: note.creatorname
    markerLabelProperty: file.basename
    colorProperty: note.creationtype
    colorMode: property
    imageProperty: note.image
    thumbPlacement: bar
    thumbSize: 24
    labelPosition: inside
    markerLanes: 3
    markerRotation: 90
    focusOnHover: true
    showMarkerLines: true
    sortOrder: start
    rowHeight: 28
    title: History timeline
    order:
      - note.creatorname
      - note.creatorborn
      - note.creatordeath
      - note.publishdate
      - note.creationtype
      - note.image
```

`sortOrder` accepts `base` (keep the Base sort), `start`, `end` or `label`.

### Horizontal zoom

The zoom only affects the **horizontal (time) axis** — row height, font size and portraits
stay exactly the same. On a compact timeline, zooming in spreads the events apart so the
event labels stop stacking downwards, and the label block gets shorter instead of pushing the
chart off the bottom of the screen. The zoom level is stored in the `zoom` field of the `.base`
view, so it survives a reload.

Four ways to use it:

| How | What to do |
| --- | --- |
| **Wheel** (recommended) | **`⌘/Ctrl + Shift + wheel`** or **`Alt + Shift + wheel`** — zooms around the year under the pointer, so the point you are looking at stays put |
| **Buttons** | `−` / `100%` / `＋` in the top-right corner of the chart (a "fit width" button appears once you are zoomed); each click is ×1.25 / ÷1.25 around the centre of the viewport |
| **Commands** | `History Gantt: Zoom in horizontally` / `Zoom out horizontally` / `Fit timeline to width` — bind any hotkey under Settings → Hotkeys |
| **View settings** | Layout → "Horizontal zoom" slider, 0.5–8× |

Nothing else is hijacked: `⌘/Ctrl + wheel` without Shift still zooms the whole app,
`Shift + wheel` still scrolls sideways and `Alt + wheel` still scrolls vertically. Horizontal
zoom only triggers when Shift and (⌘/Ctrl or Alt) are held together.

To move the portraits back into the left column, set `thumbPlacement: gutter`.
To decide yourself what the left column shows, add `leftColumnProperty: note.publishdate` or
`leftColumnTemplate: '{creatorborn} → {creatordeath}'` (the template wins). When neither is
set and `thumbPlacement` is not `gutter`, the left column disappears entirely and the timeline
takes the full width.

## Plugin settings

Settings → History Gantt:

- **Use fallback fields** — use the defaults below when a Base does not configure a property
  (on by default).
- **Fallback properties** — start / end / marker / bar label / event label / colour / portrait /
  tooltip. The defaults are `creatorborn`, `creatordeath`, `publishdate`, `creatorname`,
  `creationtype` and `image`.
- **Palette** — comma- or newline-separated colours, twelve by default. Values are sorted and
  then assigned in order, so the same value always gets the same colour.
- **Colour overrides** — one `key=#rrggbb` per line, for example:

  ```
  done=#4f8df5
  in progress=#f2994a
  ```

  Overrides beat the palette, so this is how you pin a value to a fixed colour.

> Note: because colours are assigned by sorted position, filtering the Base so that a value
> disappears can shift the colours of the others. Use colour overrides to pin them.

## Date formats

The start, end and marker properties accept:

- `1785` (a year — placed at January 1st)
- `1736-06-14`, `1736/6/14`, `1736.06.14`
- `1736年6月14日`, `1785年`
- ISO timestamps such as `1736-06-14T00:00:00`
- `500 BC`, `公元前500`

Short spans (under six years) switch the axis to month or day ticks; spans of decades or
centuries use year ticks.

## Preview page

A standalone page that draws the chart without Obsidian, so you can see the layout before
installing anything:

```bash
node preview/build.mjs                        # built-in demo data
node preview/build.mjs "/path/to/Your Vault"  # your own notes instead
# then open preview/index.html in a browser
```

With a vault it **finds notes by their `creatorborn` / `creatorname` frontmatter**, so moving
or renaming folders does not break it. Twelve layouts are rendered, one per anchor:

| Anchor | Layout |
| --- | --- |
| `#A` | Portraits at the left end of the bar + vertical event labels (default) |
| `#B` | Portraits in the left column |
| `#C` | Portraits in the bar + a frontmatter property in the left column |
| `#D` | Birth → death years in the left column, no portraits |
| `#E` | Horizontal event labels (3 lanes, overflow folded) |
| `#F` | Event labels slanted 45° |
| `#G` | Large portraits inside the bar (32px, row height 40) |
| `#H` | No portraits |
| `#I` | Hover focus (the hover is simulated) |
| `#J` | One colour per row + a `formula.creatorage` column |
| `#K` | Horizontal zoom 300% |
| `#L` | Zoom 300% with horizontal event labels |

`preview/index.html#B` renders a single layout.

## Development

```bash
npm install
npm run build     # tsc --noEmit + esbuild
npm test          # node --test test/*.test.ts  (59 tests)
npm run lint      # eslint with eslint-plugin-obsidianmd
npm run dev       # watch mode
npm run preview   # build the standalone preview page (built-in demo data)
```

Layout of the source:

| File | Responsibility |
| --- | --- |
| `src/dates.ts` | Decimal-year maths, date parsing, axis ticks |
| `src/colors.ts` | Palette, colour overrides, contrast colour |
| `src/layout.ts` | Scale/zoom, text measuring, **2D event label packing**, row sorting |
| `src/extract.ts` | Bases entries → rows / markers (property values, templates, colours, portrait links) |
| `src/render.ts` | DOM rendering (pure front end, no Obsidian API, hence testable) |
| `src/options.ts` | View option definitions + reading the Bases view config |
| `src/view.ts` | The `BasesView` implementation: data pipeline, clicks, hover preview, resize |
| `src/main.ts` | Plugin entry, `registerBasesView`, settings tab, zoom commands |

## License

MIT
