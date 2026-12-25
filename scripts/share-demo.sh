#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
for tool in node npm curl ollama nginx cloudflared; do
  command -v "$tool" >/dev/null || { echo "Не установлен $tool"; exit 1; }
done
for port in 17860 17861; do
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null; then echo "Порт $port занят"; exit 1; fi
done
dir=$(mktemp -d /tmp/roomslot-demo.XXXXXXXX)
pids=()
cleanup() {
  for pid in "${pids[@]:-}"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  done
}
trap cleanup EXIT
trap 'exit 0' INT TERM HUP
export AI_PROVIDER=ollama OLLAMA_MODEL=qwen2.5:7b OLLAMA_URL=http://127.0.0.1:11434
export OLLAMA_HOST=127.0.0.1:11434
export DATABASE_PATH="$dir/demo.db" PORT=17861
export CLOUD_AI_API_KEY="" CLOUD_AI_URL="" CLOUD_AI_MODEL=""
ready() {
  for ((i=0;i<60;i++)); do
    if curl --max-time 2 -fsS "$1" >/dev/null 2>&1; then return; fi
    sleep 1
  done
  echo "Нет ответа от $1"; exit 1
}
if ! curl -fsS "$OLLAMA_URL/api/tags" >/dev/null 2>&1; then
  if [[ -d .local/models ]]; then export OLLAMA_MODELS="$PWD/.local/models"; fi
  OLLAMA_NO_CLOUD=1 ollama serve >"$dir/ollama.log" 2>&1 & pids+=("$!")
  ready "$OLLAMA_URL/api/tags"
fi
ollama show "$OLLAMA_MODEL" >/dev/null 2>&1 || ollama pull "$OLLAMA_MODEL"
[[ -d node_modules ]] || npm ci
if [[ ! -f .next/standalone/server.js ]]; then DATABASE_PATH=":memory:" npm run build:demo; fi
[[ "$DATABASE_PATH" == "$dir/demo.db" && ! -e "$dir/demo.db" ]] || exit 1
DATABASE_PATH="$dir/demo.db" node --import tsx scripts/seed.ts
echo "Прогреваю Qwen 2.5 7B на CPU…"
node --import tsx scripts/show-ai.ts --today >"$dir/warmup.json"
node scripts/start-local.mjs >"$dir/next.log" 2>&1 & pids+=("$!")
ready "http://127.0.0.1:17861/api/rooms"
nginx -p "$dir/" -c "$PWD/deploy/demo-nginx.conf" -g 'daemon off;' & pids+=("$!")
ready "http://127.0.0.1:17860/api/rooms"
echo 'Проверка на этом компьютере — http://127.0.0.1:17860'
echo 'Только вымышленные данные. Ссылка откроет общий список и отмену броней. Для остановки нажмите Ctrl+C.'
if [[ "${1:-}" == "--local" ]]; then wait; exit; fi
read -r -p 'Открыть временный доступ через Cloudflare? Введите YES для запуска: ' answer
[[ "$answer" == YES ]] || exit 0
cloudflared tunnel --url http://127.0.0.1:17860 --no-autoupdate
