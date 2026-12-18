#!/bin/bash
# PageSpeed(Lighthouse 모바일, PageSpeed와 같은 설정)를 클라우드에서 직접 재기. PageSpeed 사이트·API는 하루 한도(429)가 자주 차서 만듦(2026-12-15).
# 언제: 사용자가 "PageSpeed에서 고칠 수 있는 것 고쳐줘" 할 때, 화면 속도·접근성(글자 대비·크기)을 고치기 전·후.
# bash tools/dev/lighthouse.sh [--local] [페이지 …]
#   기본: 실제 사이트 https://seilsci.github.io/stock-score/ 의 index.html journal.html backtest.html
#   --local: 이 저장소를 작은 서버(127.0.0.1:8765)로 띄워 올리기 전 파일을 잼(gzip이 없어 큰 JSON을 받는 journal은 실제보다 훨씬 느림 → 전·후를 같은 곳에서 비교)
#   다른 사이트는 전체 주소로: bash tools/dev/lighthouse.sh https://seilsci.github.io/household/ https://seilsci.github.io/todo/
# 찍는 것: 점수 4개, FCP·LCP·TBT·CLS·SI, 가장 늦게 그려진 큰 요소(LCP), 감점 항목(나쁜 순 12개). 전체 JSON은 $LH_DIR(저장소 밖).
# 환경 탓(실제 문제 아님): 방문 집계(cloud.umami.is)가 막혀 errors-in-console 0점·ERR_TUNNEL. 검색(SEO) 50~60은 일부러(noindex).
# 2026-12-16 세 계정 판(tools/dev·household-ledger tools/test·tools/check)을 이것 하나로 합침.
set -u
LOCAL=; [ "${1:-}" = --local ] && { LOCAL=1; shift; }
PAGES=${*:-index.html journal.html backtest.html}
R=$(cd "$(dirname "$0")/../.." && pwd); LH_DIR=${LH_DIR:-${TMPDIR:-/tmp}/lh}; mkdir -p "$LH_DIR"
[ -x "$LH_DIR/node_modules/.bin/lighthouse" ] || (cd "$LH_DIR" && npm i -s lighthouse@12 >/dev/null)   # 처음 한 번(1분쯤)
export CHROME_PATH=${CHROME_PATH:-$(ls -d /opt/pw-browsers/chromium-*/chrome-linux*/chrome 2>/dev/null | head -1)}
BASE=https://seilsci.github.io/stock-score/
if [ -n "$LOCAL" ]; then
  (cd "$R" && exec python3 -m http.server 8765 --bind 127.0.0.1 >/dev/null 2>&1) & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; sleep 1
  BASE=http://127.0.0.1:8765/
fi
for P in $PAGES; do
  N=$(echo "$P" | tr -c 'A-Za-z0-9\n' _)
  U=$BASE$P; [[ $P == http* ]] && U=$P
  timeout 180 "$LH_DIR/node_modules/.bin/lighthouse" "$U" --quiet --output=json --output-path="$LH_DIR/$N.json" \
    --chrome-flags="--headless=new --no-sandbox" >/dev/null 2>&1 || { echo "$P: 실패"; continue; }
  node -e '
const r=require(process.argv[1]),c=r.categories,a=r.audits,s=k=>Math.round((c[k]||{}).score*100);
console.log(`\n## ${process.argv[2]}  성능 ${s("performance")} · 접근성 ${s("accessibility")} · 권장 ${s("best-practices")} · 검색 ${s("seo")}`);
console.log(["first-contentful-paint","largest-contentful-paint","total-blocking-time","cumulative-layout-shift","speed-index"].map(k=>a[k].title.split(" ").map(w=>w[0]).join("")+" "+a[k].displayValue).join(" · "));
const sn=[];(function f(o){if(o&&typeof o==="object"){if(o.snippet)sn.push(o.snippet);Object.values(o).forEach(f);}})(a["largest-contentful-paint-element"]);if(sn[0])console.log("가장 큰 그림(LCP):",sn[0].slice(0,90));
Object.values(a).filter(x=>x.score!==null&&x.score<0.9&&!["informative","notApplicable","manual"].includes(x.scoreDisplayMode))
 .sort((x,y)=>x.score-y.score).slice(0,12).forEach(x=>console.log(`- ${x.id} (${Math.round(x.score*100)}) ${x.title}${x.displayValue?" · "+x.displayValue:""}`));
' "$LH_DIR/$N.json" "$P"
done
echo; echo "자세한 결과: $LH_DIR/*.json"
