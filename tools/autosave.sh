#!/bin/bash
# Автосохранение студии: коммит и отправка всего нового после каждого хода (Stop-хук в .claude/settings.json).
#   autosave.sh       тихо; печатает строку для хука, только когда нужен человек
#   autosave.sh -v    печатает, что сделал
# Не отправляет изменение, похожее на ключ, и файлы больше 25 МБ. Без origin только коммитит.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
V="${1:-}"; say() { [ "$V" = "-v" ] && echo "$*"; return 0; }
warn() { python3 -c 'import json,sys; print(json.dumps({"systemMessage": sys.argv[1]}, ensure_ascii=False))' "$1"; }
g() { git -C "$ROOT" "$@"; }
g rev-parse --git-dir >/dev/null 2>&1 || { say "не git-репозиторий"; exit 0; }
BR="$(g rev-parse --abbrev-ref HEAD)"
push() { g remote get-url origin >/dev/null 2>&1 || { say "origin не задан, только коммит"; return 0; }
  g push -q -u origin "$BR" >/dev/null 2>&1 && return 0
  g pull -q --rebase origin "$BR" >/dev/null 2>&1 || { g rebase --abort >/dev/null 2>&1; return 1; }
  g push -q -u origin "$BR" >/dev/null 2>&1; }

g add -A >/dev/null 2>&1
if g diff --cached --quiet; then
  [ -n "$(g log --oneline "origin/$BR..HEAD" 2>/dev/null)" ] && push && say "отправлены прежние коммиты"
  say "нечего сохранять"; exit 0
fi

HITS="$(g diff --cached -U0 | awk '
  /^\+\+\+ b\// { f=substr($0,7) }
  /^\+/ && !/^\+\+\+/ {
    if ($0 ~ /sk_[A-Za-z0-9]{24,}|sk-[A-Za-z0-9_-]{24,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|xox[bap]-[A-Za-z0-9-]{20,}|AIza[0-9A-Za-z_-]{30,}/) print f
    else if (tolower($0) ~ /(api[_-]?key|secret|token|password)["\x27 ]*[:=][ ]*["\x27]?[a-z0-9_\/+-]{32,}/) print f
  }' | sort -u | head -5 | tr '\n' ' ')"
if [ -n "$HITS" ]; then g reset -q >/dev/null 2>&1
  warn "Автосохранение остановлено: в изменениях похоже есть ключ или пароль (файлы: $HITS). Ничего не отправлено."; exit 0; fi

BIG=""
while IFS= read -r f; do [ -f "$ROOT/$f" ] || continue
  s=$(stat -c%s "$ROOT/$f" 2>/dev/null || stat -f%z "$ROOT/$f" 2>/dev/null || echo 0)
  [ "$s" -gt 26214400 ] && { g reset -q -- "$f" >/dev/null 2>&1; BIG="$BIG $f"; }
done < <(g diff --cached --name-only --diff-filter=AM)
[ -n "$BIG" ] && warn "Автосохранение: файлы больше 25 МБ не отправлены:$BIG"
g diff --cached --quiet && exit 0

N=$(g diff --cached --name-only | wc -l | tr -d ' ')
AREAS=$(g diff --cached --name-only | awk -F/ '{ if (NF>2) print $1"/"$2; else print $1 }' | sort | uniq -c | sort -rn | head -5 | awk '{printf "%s%s (%s)", (NR>1?", ":""), $2, $1}')
g -c user.name="${STUDIO_GIT_NAME:-studio}" -c user.email="${STUDIO_GIT_EMAIL:-studio@localhost}" commit -q -m "Autosave $(date '+%Y-%m-%d %H:%M'): $N files: $AREAS" >/dev/null 2>&1 || { say "коммит не удался"; exit 0; }
push || { warn "Автосохранение: сохранено на этой машине, но не отправлено на GitHub. Следующее сохранение попробует снова."; exit 0; }
say "сохранено: $N файлов: $AREAS"
