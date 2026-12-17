#!/usr/bin/env python3
"""저장소별 하루 커밋 수 → commits/data.json (commits/index.html이 그림)
언제: 2026-12-17 "한곳에서 누적해서 보고싶어서". Claude 작업이 끝날 때 notecheck 훅이 자동으로 부름(손으로 돌려도 됨).
쓰는 법: python3 tools/dev/commit_stats.py [--no-fetch] [--out 파일]   (--out: 그 파일을 옛 값으로 읽고 거기에 씀, 훅이 씀)
  /home/user(이 저장소의 부모) 아래 저장소들의 origin/main 기록을 KST 날짜별로 셈(merge 제외).
  claude = 작성자나 Co-Authored-By에 claude가 있는 커밋. 여기 없는 저장소는 기존 data.json 값을 그대로 둠.
  훅이 올리는 자동 커밋(제목 'commit-stats:')은 세지 않음.
통과 기준: data.json이 만들어지고 days 합 = 저장소별 total, 출력 줄의 '오늘' 수가 git log로 센 것과 같음.
"""
import json, os, subprocess, sys, datetime as dt
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE = os.path.dirname(ROOT)
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else os.path.join(ROOT, 'commits', 'data.json')
REPOS = ['household-ledger', 'stock-score', 'decoder-helper', 'seilsci-homepage', 'galaxy-ko', 'seil-ledger-appscript', 'seil-bizautomation-vba']
KST = dt.timezone(dt.timedelta(hours=9))

def git(r, *a):
    return subprocess.run(['git', '-C', r, *a], capture_output=True, text=True).stdout

def count(r, fetch):
    if fetch: subprocess.run(['git', '-C', r, 'fetch', '-q', 'origin', 'main'], capture_output=True, timeout=60)
    ref = 'origin/main' if git(r, 'rev-parse', '-q', '--verify', 'origin/main').strip() else 'HEAD'
    out = git(r, 'log', ref, '--no-merges', '--format=%at\x1f%an %ae\x1f%(trailers:key=Co-Authored-By,valueonly,separator=;)\x1f%s\x1e')
    days = defaultdict(lambda: [0, 0])
    for rec in out.split('\x1e'):
        p = rec.strip('\n').split('\x1f')
        if len(p) < 4 or not p[0].strip() or p[3].startswith('commit-stats:'): continue
        d = dt.datetime.fromtimestamp(int(p[0]), KST).strftime('%Y-%m-%d')
        days[d][0] += 1
        if 'claude' in (p[1] + p[2]).lower(): days[d][1] += 1
    return dict(sorted(days.items()))

def main():
    fetch = '--no-fetch' not in sys.argv
    try: old = json.load(open(OUT))
    except Exception: old = {'repos': {}}
    data = {'updated': dt.datetime.now(KST).strftime('%Y-%m-%d %H:%M'), 'repos': old.get('repos', {})}
    today = dt.datetime.now(KST).strftime('%Y-%m-%d')
    names = [n for n in REPOS if os.path.isdir(os.path.join(BASE, n, '.git'))]
    with ThreadPoolExecutor(8) as ex:   # 저장소마다 fetch·log를 동시에(7곳 0.5초, 2026-12-18)
        res = list(ex.map(lambda n: count(os.path.join(BASE, n), fetch), names))
    for name, days in zip(names, res):
        data['repos'][name] = {'days': days}
        print(f"{name:24} 누적 {sum(v[0] for v in days.values()):4}  오늘 {days.get(today, [0, 0])[0]:3}")
    os.makedirs(os.path.dirname(OUT) or ".", exist_ok=True)
    s = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    with open(OUT, 'w') as f: f.write(s + '\n')

if __name__ == '__main__':
    main()
