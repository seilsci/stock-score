#!/usr/bin/env python3
"""손으로 고치는 페이지의 판 번호(새 판 자동 갱신) — 가계부 build.py와 같은 방식
두 저장소에 같은 파일: seilsci.github.io tools/page_ver.py · stock-score tools/dev/page_ver.py(고치면 둘 다).
언제: 2026-12-18 commits/(커밋 기록) "가계부에 있는 캐쉬 자동 갱신 방법 적용해줘 바로 반영이 안되네",
  2026-12-19 stock-score 세 쪽(index·journal·backtest) "다른 홈페이지도 이 로직을 다 적용해줘".
하는 일: 페이지 안 `var PB='xxxxxxxx';`를 판 번호로 바꾸고 판 파일을 같이 씀.
  판 번호 = (페이지 + 페이지가 부르는 같은 폴더의 .js·.css) md5 앞 8자리 → tidy.js 같은 공용 파일만 고쳐도 판이 바뀜.
  판 파일 = index.html은 옆 version.txt, 그 밖의 페이지는 옆 '이름.ver.txt'(예: journal.ver.txt) — 한 폴더에 여러 쪽이어도 따로.
  페이지는 열 때·돌아올 때 판 파일을 캐시 없이 읽어 자기 판과 다르면(폰이 복원한 옛 탭·브라우저 캐시) 새로 받아 새로고침.
쓰는 법: python3 tools/page_ver.py index.html [journal.html …]   (페이지나 공용 js·css를 고칠 때마다, 커밋 전)
  --check: 고치지 않고 판 번호가 맞는지만(틀리면 종료 코드 1). screen_check.js·pages.js가 이 검사를 함.
통과 기준: 두 번 돌려도 판 번호가 같고, 판 파일 = 페이지 PB.
"""
import hashlib, os, re, sys
PAT = re.compile(r"var PB='[0-9a-f]{8}';")
ASSET = re.compile(r'''(?:src|href)=["']([^"':?#]+\.(?:js|css))(?:\?[^"']*)?["']''')   # 같은 폴더(주소에 : 없는) js·css
def ver(p, html):
    h = hashlib.md5(PAT.sub("var PB='00000000';", html).encode('utf-8'))
    d = os.path.dirname(os.path.abspath(p))
    for a in sorted(set(ASSET.findall(html))):
        f = os.path.join(d, a)
        if os.path.isfile(f): h.update(open(f, 'rb').read())
    return h.hexdigest()[:8]
def vfile(p):
    b = os.path.basename(p)
    return os.path.join(os.path.dirname(os.path.abspath(p)), 'version.txt' if b == 'index.html' else os.path.splitext(b)[0] + '.ver.txt')
bad = 0
for p in [a for a in sys.argv[1:] if not a.startswith('--')]:
    html = open(p, encoding='utf-8').read()
    assert len(PAT.findall(html)) == 1, p + ": var PB='........'; 자리가 한 번 있어야 함"
    v, vf = ver(p, html), vfile(p)
    cur = open(vf).read().strip() if os.path.exists(vf) else ''
    if '--check' in sys.argv:
        ok = f"var PB='{v}';" in html and cur == v; bad += not ok
        print(('ok   ' if ok else '틀림 ') + p + ' 판 ' + v + ('' if ok else ' (page_ver.py ' + p + ' 를 돌리세요)')); continue
    open(p, 'w', encoding='utf-8').write(PAT.sub(f"var PB='{v}';", html))
    open(vf, 'w').write(v + '\n')   # 페이지를 먼저 쓰고 판 번호를 뒤에
    print('판', v, p, '→', os.path.basename(vf))
sys.exit(1 if bad else 0)
