#!/bin/zsh
set -eu
cd "${0:A:h}"
if ! command -v node >/dev/null; then
  bundled="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
  export PATH="$bundled:$PATH"
fi
if ! command -v node >/dev/null; then
  print -u2 '需要 Node.js 24 或更高版本。请参阅 README.md。'
  exit 1
fi
if [[ ! -d node_modules ]]; then
  print -u2 '尚未安装依赖。请先按 README.md 安装。'
  exit 1
fi
exec node --env-file-if-exists=.env server/index.mjs
