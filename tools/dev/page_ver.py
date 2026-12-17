#!/usr/bin/env python3
"""손으로 고치는 페이지의 판 번호(새 판 자동 갱신) — 가계부 build.py와 같은 방식
언제: 2026-12-18 commits/(커밋 기록) "가계부에 있는 캐쉬 자동 갱신 방법 적용해줘 바로 반영이 안되네".
하는 일: 페이지 안 `var PB='xxxxxxxx';`를 파일 내용 md5 앞 8자리로 바꾸고 옆에 version.txt를 같이 씀.
  페이지는 열 때·돌아올 때 version.txt를 캐시 없이 읽어 자기 판과 다르면(폰이 복원한 옛 탭·브라우저 캐시) 새로 받아 새로고침.
쓰는 법: python3 tools/dev/page_ver.py commits/index.html   (페이지를 고칠 때마다, 커밋 전)
  --check: 고치지 않고 판 번호가 맞는지만(틀리면 종료 코드 1). tools/dev/pages.js도 같은 검사를 함.
통과 기준: 두 번 돌려도 판 번호가 같고, version.txt = 페이지 PB.
"""
import hashlib, os, re, sys
PAT = re.compile(r"var PB='[0-9a-f]{8}';")
def ver(html): return hashlib.md5(PAT.sub("var PB='00000000';", html).encode('utf-8')).hexdigest()[:8]
bad = 0
for p in [a for a in sys.argv[1:] if not a.startswith('--')]:
    html = open(p, encoding='utf-8').read()
    assert len(PAT.findall(html)) == 1, p + ": var PB='........'; 자리가 한 번 있어야 함"
    v, vf = ver(html), os.path.join(os.path.dirname(os.path.abspath(p)), 'version.txt')
    cur = open(vf).read().strip() if os.path.exists(vf) else ''
    if '--check' in sys.argv:
        ok = f"var PB='{v}';" in html and cur == v; bad += not ok
        print(('ok   ' if ok else '틀림 ') + p + ' 판 ' + v + ('' if ok else ' (python3 tools/dev/page_ver.py ' + p + ' 를 돌리세요)')); continue
    open(p, 'w', encoding='utf-8').write(PAT.sub(f"var PB='{v}';", html))
    open(vf, 'w').write(v + '\n')   # 페이지를 먼저 쓰고 판 번호를 뒤에
    print('판', v, p)
sys.exit(1 if bad else 0)
