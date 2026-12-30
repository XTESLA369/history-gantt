#!/usr/bin/env bash
# Build the plugin and install it into an Obsidian vault.
#
#   bash install.sh                 # needs OBSIDIAN_VAULT
#   bash install.sh "/path/to/Vault"
set -euo pipefail

PLUGIN_ID="history-gantt"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VAULT="${1:-${OBSIDIAN_VAULT:-}}"

if [ -z "$VAULT" ]; then
	echo "用法：bash install.sh \"/path/to/Your Vault\"" >&2
	echo "（也可以先 export OBSIDIAN_VAULT=\"/path/to/Your Vault\"）" >&2
	exit 1
fi

if [ ! -d "$VAULT/.obsidian" ]; then
	echo "✗ 不是 Obsidian 库（缺少 .obsidian）：$VAULT" >&2
	exit 1
fi

echo "→ 构建…"
cd "$SRC_DIR"
[ -d node_modules ] || npm install --cache "$SRC_DIR/../.npm-cache" --prefer-offline
npm run build

TARGET="$VAULT/.obsidian/plugins/$PLUGIN_ID"
mkdir -p "$TARGET"
cp "$SRC_DIR/main.js" "$SRC_DIR/manifest.json" "$SRC_DIR/styles.css" "$TARGET/"
echo "→ 已复制到 $TARGET"

# Enable the plugin (add to community-plugins.json if not already there).
CONF="$VAULT/.obsidian/community-plugins.json"
node -e '
const fs = require("fs");
const [conf, id] = process.argv.slice(1);
let list = [];
try { list = JSON.parse(fs.readFileSync(conf, "utf8")); } catch { list = []; }
if (!Array.isArray(list)) list = [];
if (!list.includes(id)) {
	list.push(id);
	fs.writeFileSync(conf, JSON.stringify(list, null, 2) + "\n");
	console.log("→ 已启用：" + id);
} else {
	console.log("→ 已在启用列表中：" + id);
}
' "$CONF" "$PLUGIN_ID"

echo "✓ 完成。在 Obsidian 里重新加载（命令面板 → Reload app without saving）即可使用。"
