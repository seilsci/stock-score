#!/bin/bash
# PageSpeed(Lighthouse) 로컬 측정. 구글 PageSpeed API는 429가 잦아 로컬로 돌림. 사용: bash tools/dev/lighthouse.sh index.html [journal.html …]
# 샌드박스는 외부 글꼴·umami에 못 닿아 LCP 느림·ERR_TUNNEL 콘솔 오류는 환경 탓(실제 아님).
R=$(cd "$(dirname "$0")/../.." && pwd); L=${TMPDIR:-/tmp}/lh; mkdir -p $L; cd $L
[ -d node_modules/lighthouse ] || npm i lighthouse@12 >/dev/null 2>&1
(cd $R && python3 -m http.server 8765 >/dev/null 2>&1 & echo $! > $L/srv.pid); sleep 1
for f in "$@"; do
  npx lighthouse http://localhost:8765/$f --chrome-path=/opt/pw-browsers/chromium --chrome-flags="--headless --no-sandbox" --form-factor=mobile --only-categories=performance,accessibility,best-practices,seo --output=json --output-path=$L/$f.json --quiet
  node -e 'const r=require(process.argv[1]);console.log(process.argv[2],Object.entries(r.categories).map(([k,v])=>k+" "+Math.round(v.score*100)).join(" | "))' $L/$f.json $f
done
kill $(cat $L/srv.pid) 2>/dev/null
