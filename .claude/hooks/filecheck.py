#!/usr/bin/env python3
"""filecheck.js가 부르는 파이썬·yml 점검: 문법 · 같은 함수 두 번 · 어디에도 없는 이름. 표준 입력에서 파일을 한 줄에 하나씩 받아 '파일:줄  무엇'을 찍음(없으면 아무것도 안 찍음)
10곳 같은 파일(원본 household-ledger, common_sync.py가 복사). 혼자 돌릴 땐 echo a.py | python3 .claude/hooks/filecheck.py"""
import ast, builtins, os, sys, symtable

GIVEN = set(dir(builtins)) | {'__file__', '__name__', '__doc__', '__spec__', '__package__', '__loader__', '__builtins__', '__path__', '__annotations__', '__class__'}


def twice(tree):
    """같은 블록에 같은 이름의 함수·클래스가 두 번(꾸밈말 @… 붙은 것은 뺌 — property.setter 등)."""
    for n in ast.walk(tree):
        for L in (getattr(n, k, None) for k in ('body', 'orelse', 'finalbody')):
            seen = {}
            for d in L if isinstance(L, list) else ():
                if isinstance(d, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and not d.decorator_list:
                    if d.name in seen:
                        yield d.lineno, f'같은 이름이 두 번(나중 것이 조용히 덮음): {d.name} (앞의 것 {seen[d.name]}줄)'
                    seen[d.name] = d.lineno


def nowhere(tree, src, f):
    """파일 어디에서도 정하지 않은 이름."""
    if any(isinstance(n, ast.ImportFrom) and n.names[0].name == '*' for n in ast.walk(tree)):
        return
    top = symtable.symtable(src, f, 'exec')
    tables, i = [top], 0
    while i < len(tables):
        tables += tables[i].get_children()
        i += 1
    have = GIVEN | {s.get_name() for t in tables for s in t.get_symbols() if (t is top or s.is_declared_global()) and (s.is_assigned() or s.is_imported() or s.is_namespace())}
    lost = {s.get_name() for t in tables for s in t.get_symbols() if s.is_referenced() and (t is top or s.is_global()) and s.get_name() not in have}
    for n in ast.walk(tree):
        if isinstance(n, ast.Name) and n.id in lost:
            lost.discard(n.id)
            yield n.lineno, f'어디에도 없는 이름: {n.id}'


def main():
    out = []
    for f in filter(None, sys.stdin.read().split('\n')):
        with open(f, 'rb') as h:
            src = h.read()
        if f.endswith('.py'):
            try:
                tree = ast.parse(src, f)
            except (SyntaxError, ValueError) as e:
                out.append(f'{f}:{getattr(e, "lineno", 0)}  문법 오류: {e.args[0]}')
                continue
            out += [f'{f}:{n}  {m}' for n, m in sorted([*twice(tree), *nowhere(tree, src, f)])]
        else:
            try:
                import yaml
            except ImportError:   # 없으면 yml은 안 봄
                continue
            try:
                list(yaml.safe_load_all(src))
            except yaml.YAMLError as e:
                m = getattr(e, 'problem_mark', None)
                out.append(f'{f}:{m.line + 1 if m else 0}  yml 오류: {getattr(e, "problem", None) or e}')
    sys.stdout.reconfigure(encoding='utf-8')
    print('\n'.join(out))


main()
