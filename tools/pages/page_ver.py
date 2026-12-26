#!/usr/bin/env python3
"""화면 파일 마무리: ① 공통 화면 코드(common.js) 넣기 ② 판 번호(새 판 자동 갱신)
화면 있는 저장소 모두 같은 파일(tools/pages/) — 고치는 곳은 household-ledger 하나, tools/dev/common_sync.py --apply가 common.js와 같이 복사(2026-12-22 사용자 "공통 함수로 묶는 작업을 다른 저장소에 있는 코드들에 전체적으로 적용").
언제: 손으로 고치는 페이지(주식 세 쪽·순위컷·커밋 기록·디코더)나 그 페이지가 부르는 같은 폴더 js·css, common.js를 고칠 때마다 커밋 전. 가계부·할 일·항공권은 build.py가 이 파일의 함수를 씀(따로 안 돌림).
① 페이지 <head> 맨 앞의 <script>/*@common err,try,ver … */ … /*@common-end*/</script> 안을 common.js의 그 구역들로 채움(줄 전체가 주석인 줄은 뺌).
   페이지가 부르는데 안 적은 구역, 적었는데 안 쓰는 구역이 있으면 멈추고 알림.
   그 저장소 쪽들만 같이 쓰는 코드(예: 주식 점수 풀이)는 옆의 local.js에 같은 꼴(//@이름 설명)로 — 그 저장소 것이라 복사하지 않음.
② 페이지 안 `var PB='xxxxxxxx';`를 판 번호로 바꾸고 판 파일을 같이 씀(2026-12-18 사용자 "가계부에 있는 캐쉬 자동 갱신 방법 적용해줘 바로 반영이 안되네", 12-19 "다른 홈페이지도 이 로직을 다 적용해줘").
   판 번호 = (페이지 + 페이지가 부르는 같은 폴더의 .js·.css) md5 앞 8자리 → tidy.js 같은 공용 파일만 고쳐도 판이 바뀜. PB가 없는 페이지(디코더: 판 확인이 따로 있음)는 ①만.
   판 파일 = index.html은 옆 version.txt, 그 밖의 페이지는 옆 '이름.ver.txt'(예: journal.ver.txt) — 한 폴더에 여러 쪽이어도 따로.
   페이지는 열 때·돌아올 때 판 파일을 캐시 없이 읽어 자기 판과 다르면(폰이 복원한 옛 탭·브라우저 캐시) 새로 받아 새로고침(common.js pgVer).
쓰는 법: python3 tools/pages/page_ver.py index.html [journal.html …]
  --check: 고치지 않고 ①②가 맞는지만(틀리면 종료 코드 1). 저장소의 화면 시험(pages.js·screen_check.js)과 올리기 전 훅이 이 검사를 함.
통과 기준: 두 번 돌려도 판 번호가 같고, 판 파일 = 페이지 PB, --check가 모두 ok.
"""
import hashlib, json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
BLOCK = re.compile(r'<script>/\*@common ([a-z,]+)[^\n]*\n[\s\S]*?/\*@common-end\*/</script>')
HEAD = '<script>/*@common %s — 공통 화면 코드(원본 household-ledger tools/pages/common.js%s). 여기서 고치지 않음: page_ver.py·build.py가 채움 */\n'
PAT = re.compile(r"var PB='[0-9a-f]{8}';")
ASSET = re.compile(r'''(?:src|href)=["']([^"':?#]+\.(?:js|css))(?:\?[^"']*)?["']''')   # 같은 폴더(주소에 : 없는) js·css


def code_of(text):
    """쪽에 넣을 코드: 줄 전체가 주석인 줄·빈 줄을 뺀 것(여러 줄에 걸친 글이 없는 공통 파일에만)."""
    return ''.join(l + '\n' for l in text.split('\n') if l.strip() and not l.lstrip().startswith('//'))


def parts(f='common.js'):
    """공통 파일을 구역(//@이름)별 코드로. 없는 파일(local.js)은 빈 것."""
    out, name, p = {}, None, os.path.join(HERE, f)
    for l in open(p, encoding='utf-8').read().split('\n') if os.path.isfile(p) else []:
        m = re.match(r'//@([a-z]+) ', l)
        if m:
            name = m.group(1)
            assert name not in out, f + ': 같은 구역 두 번 ' + name
            out[name] = []
        elif name:
            out[name].append(l)
    return {k: code_of('\n'.join(v)) for k, v in out.items()}


def put(html, name=''):
    """페이지의 공통 자리를 채운 글. 자리가 없으면 그대로. 구역이 모자라거나 남으면 멈춤."""
    m = BLOCK.search(html)
    if not m:
        return html
    P, L, want = parts(), parts('local.js'), m.group(1).split(',')
    if set(P) & set(L):
        sys.exit('local.js 구역 이름이 common.js와 겹침: ' + ','.join(set(P) & set(L)))
    P.update(L)
    bad = [w for w in want if w not in P]
    if bad:
        sys.exit(f'{name}: 없는 구역 {",".join(bad)} (있는 것: {",".join(P)})')
    fn = {k: re.findall(r'^function ([\w$]+)\(', v, re.M) for k, v in P.items()}
    rest = html[:m.start()] + html[m.end():]
    use = lambda f, s: re.search(r'(?<![\w.$])' + re.escape(f) + (r'\(' if f == '$' else r'(?=[(.,)\s;])'), s)   # $는 글('$12')·정규식 끝에도 나와 괄호가 붙은 것만
    miss = [k for k in P if k not in want and any(use(f, rest) or any(use(f, P[w]) for w in want) for f in fn[k])]
    idle = [w for w in want if fn[w] and not any(use(f, rest) or any(use(f, P[k]) for k in want if k != w) for f in fn[w])]
    if miss or idle:
        sys.exit(f'{name}: 맨 앞 @common에 ' + ' · '.join(filter(None, ['더 적을 구역 ' + ','.join(miss) if miss else '', '안 쓰는 구역 ' + ','.join(idle) if idle else ''])))
    if {'amt', 'save'} & set(want) and 'window.SAVE=' not in rest:
        sys.exit(f'{name}: 공통 saveNow·pgAsk가 읽는 window.SAVE를 페이지가 정해야 함(var SAVE는 함수 안이면 안 보임, 2026-12-20)')
    want = [k for k in P if k in want]   # 순서는 common.js → local.js대로
    return html[:m.start()] + HEAD % (','.join(want), ' · 이 저장소 tools/pages/local.js' if set(want) & set(L) else '') + ''.join(P[k] for k in want) + '/*@common-end*/</script>' + html[m.end():]


# 판 번호 = 페이지와 페이지가 부르는 js·css의 지문 앞 8자리
def ver(p, html):
    h = hashlib.md5(PAT.sub("var PB='00000000';", html).encode('utf-8'))
    d = os.path.dirname(os.path.abspath(p))
    for a in sorted(set(ASSET.findall(html))):
        f = os.path.join(d, a)
        if os.path.isfile(f):
            h.update(open(f, 'rb').read())
    return h.hexdigest()[:8]


# 페이지 옆 판 파일 이름(index.html은 version.txt)
def vfile(p):
    b = os.path.basename(p)
    return os.path.join(os.path.dirname(os.path.abspath(p)), 'version.txt' if b == 'index.html' else os.path.splitext(b)[0] + '.ver.txt')


def write(p, html, v=None):
    """페이지를 먼저 쓰고 판 번호를 뒤에(판 번호만 새것이고 페이지는 옛것인 때가 없게)."""
    os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
    open(p, 'w', encoding='utf-8').write(html)
    if v:
        open(vfile(p), 'w', encoding='utf-8').write(v + '\n')


def stamp(html, ph):
    """build.py가 만드는 페이지(가계부·할 일·항공권): 자리 표시 ph를 판 번호(내용 md5 앞 8자리)로."""
    assert html.count(ph) == 1, ph + ' 자리가 한 번 있어야 함'
    v = hashlib.md5(html.encode('utf-8')).hexdigest()[:8]
    return html.replace(ph, v), v


def js_ok(*codes):
    """화면 코드 문법 점검(node가 있을 때): 틀리면 파일을 쓰지 않고 멈춤(2026-12-13 괄호 하나로 화면이 안 열린 일)."""
    if not shutil.which('node'):
        return
    look = "const vm=require('vm');JSON.parse(require('fs').readFileSync(0,'utf8')).forEach((c,i)=>new vm.Script(c,{filename:'화면 코드 '+(i+1)}))"
    r = subprocess.run(['node', '-e', look], input=json.dumps(codes), capture_output=True, text=True)
    if r.returncode:
        sys.exit('화면 코드 문법 오류 — 파일을 쓰지 않음\n' + r.stderr[:1500])


# 페이지마다 공통 코드와 판 번호를 채움. --check면 맞는지만 보고 틀리면 종료 코드 1
def main():
    bad, check, me = 0, '--check' in sys.argv, os.path.relpath(os.path.abspath(__file__))
    for p in [a for a in sys.argv[1:] if not a.startswith('--')]:
        old = open(p, encoding='utf-8').read()
        html, n = put(old, p), len(PAT.findall(old))
        assert n <= 1, p + ": var PB='........'; 자리는 한 번만"
        assert n or BLOCK.search(old), p + ": var PB='........'; 도 /*@common … */ 자리도 없음"
        v, vf = (ver(p, html), vfile(p)) if n else (None, None)
        html = PAT.sub(f"var PB='{v}';", html) if n else html
        if check:
            ok = html == old and (not n or os.path.exists(vf) and open(vf).read().strip() == v)
            bad += not ok
            print(('ok   ' if ok else '틀림 ') + p + (' 판 ' + v if n else ' 공통 코드') + ('' if ok else f' (python3 {me} {p} 를 돌리세요)'))
            continue
        write(p, html, v)
        print('판', v, p, '→', os.path.basename(vf)) if n else print('공통 코드', p)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
