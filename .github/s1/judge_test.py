# judge.py の 自己確認（python3 judge_test.py・exit 0＝良い）。s1-run.yml が 走る 前に 回す
import copy
from judge import judge
A = ['none', 'shadow'] * 3 + ['kaku', 'kaku']


def base():
    rs = []
    for i, a in enumerate(A):
        R = {'i': i, 'arm': a, 'red': []}
        if a == 'kaku':
            R['steps'] = [{'s': 'gi', 'x': {'n': 1}, 'fp0': 50.0, 'peak': 51.0}]
        else:
            R.update(imax=70.0 + (30 if a == 'shadow' else 0), tailmed=60.0 + (20 if a == 'shadow' else 0))
            if a == 'shadow':
                R['L2'] = 1.0
        rs.append(R)
    return {'runs': rs, 'exc': []}


def t(name, want, f, arms=A):
    r = base(); f(r); j = judge(copy.deepcopy(r), arms)
    assert j['verdict'] == want, (name, want, j)


def held(r):
    for R in r['runs']:
        if R['arm'] == 'shadow':
            R['tailmed'] = 130.0


def many(*fs):
    return lambda r: [f(r) for f in fs]


red = lambda i, w: (lambda r: r['runs'][i]['red'].append(w))
gi = lambda k, v: (lambda r: r['runs'][6]['steps'][0].update({k: v}))
t('全部 良い', 'PASS', lambda r: None)
t('gap だけ', 'NOT-MEASURED', red(1, 'gap'))
t('held 越え', 'FAIL', held)
t('held 越え＋gap', 'FAIL', many(held, red(1, 'gap')))
t('held 越え＋none の pid-pick', 'FAIL', many(held, red(0, 'pid-pick')))
t('L2', 'FAIL', red(1, 'L2'))
t('L2＋session', 'FAIL', many(red(1, 'L2'), lambda r: (r['exc'].append('500 session not created'), r['runs'].pop())))
t('session だけ', 'NOT-MEASURED', lambda r: (r['exc'].append('500 session not created'), r['runs'].pop()))
t('知らない 例外', 'FAIL', lambda r: r['exc'].append('timeout'))
t('知らない 赤', 'FAIL', red(3, 'pid-gone'))
t('便の 中の gi 越え', 'FAIL', gi('peak', 60.1))
t('gi ちょうど 10', 'PASS', gi('peak', 60.0))
t('gi の 山が 読めない', 'FAIL', gi('peak', None))
t('gi の 元が 読めない', 'FAIL', gi('fp0', None))
t('gi が err', 'FAIL', gi('x', {'err': 'null'}))
t('gi 越え＋gap', 'FAIL', many(gi('peak', 70.0), red(6, 'gap')))
t('走りが 足りない', 'NOT-MEASURED', lambda r: r['runs'].pop())
t('走りが 0本', 'NOT-MEASURED', lambda r: r['runs'].clear())
t('tailmed が 無い（赤 無し）', 'NOT-MEASURED', lambda r: r['runs'][2].update(tailmed=None))
print('judge_test ok')
