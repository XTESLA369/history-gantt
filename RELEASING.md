# Releasing & publishing this plugin

Everything below is done once; afterwards each new version is just 3 commands.

## 0. One-time local setup

The repo already points at `XTESLA369` (manifest `author` / `authorUrl`, LICENSE, README,
`package.json` repository field). Only the commit author has to be set:

```bash
git config user.name  "XTESLA369"
git config user.email "XTESLA369@users.noreply.github.com"
```

## 1. Create the GitHub repo and push

```bash
# with the GitHub CLI (brew install gh && gh auth login)
gh repo create history-gantt --public --source=. --remote=origin --push

# …or manually: create an empty repo on github.com, then
git remote add origin git@github.com:XTESLA369/history-gantt.git
git branch -M main
git push -u origin main
```

## 2. Publish a release

The tag **must equal** `manifest.json`'s `version` (no `v` prefix) — the community bot checks this.

```bash
# bump the version in manifest.json, package.json and versions.json first
git commit -am "chore: release 1.0.0"
git tag 1.0.0
git push --follow-tags
```

`.github/workflows/release.yml` then runs `npm ci && npm test && npm run build`, **attests the
build provenance** of the artifacts and creates the GitHub release with the release notes and the
three files (`main.js`, `manifest.json`, `styles.css`) attached.

## 3. Submit to the community plugin list

Open a PR against [obsidianmd/obsidian-releases](https://github.com/obsidianmd/obsidian-releases)
adding an entry to `community-plugins.json`:

```json
{
	"id": "history-gantt",
	"name": "History Gantt",
	"author": "XTESLA369",
	"description": "A Bases view that draws a history timeline gantt chart: bar labels come from any frontmatter property, portraits show up as thumbnails, event markers stagger instead of piling up, every bar gets its own colour, and hovering one entry dims the rest.",
	"repo": "XTESLA369/history-gantt"
}
```

Reviewers check that `manifest.json`'s `id` is unique, that the release tag matches `version`,
that `versions.json` lists the new version, and that the plugin does not use `innerHTML`
unsafely or download remote code.

## What the repository must not contain

- local vault paths, user names or anything that identifies a private vault
  (`preview/build.mjs` takes the vault path as an argument or `OBSIDIAN_VAULT` for that reason)
- `data.json` (personal plugin settings) — it is in `.gitignore`
- `preview/demo-data.json` / `preview/preview.js` — generated from a real vault, also ignored
