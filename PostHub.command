#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  echo '需要 Node.js 24 或更新版本。请先从 https://nodejs.org/ 安装。'
  exit 1
fi
port=$(node --env-file-if-exists=.env -p "Number(process.env.POSTHUB_PORT || 4783)")
url="http://127.0.0.1:$port"
ready() {
  curl -fsS --max-time 2 "$url/api/health" 2>/dev/null | grep -q '"app":"PostHub"'
}
if ready; then
  open "$url"
  exit 0
fi
if [[ ! -d node_modules ]]; then npm ci; fi
if [[ ! -f dist/index.html ]]; then npm run build; fi
(
  for attempt in {1..50}; do
    if ready; then open "$url"; exit 0; fi
    sleep 0.2
  done
) &
echo '请保持此窗口运行以执行定时任务。按 Control+C 停止服务。'
exec node server/index.mjs
