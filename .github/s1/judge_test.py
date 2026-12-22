# judge.py の 自己確認（python3 judge_test.py・exit 0＝良い）。s1-run.yml が 走る 前に 回す
import copy
from judge import control, judge, pool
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
    return {'runs': rs, 'exc': [], 'ticks': 1800}


def t(name, want, f, arms=A, why=None, mk=base):
    r = mk(); f(r); j = judge(copy.deepcopy(r), arms)
    assert j['verdict'] == want, (name, want, j)
    if why:  # 訳の 字まで 見る
        assert any(why in w for w in j['fail' if want == 'FAIL' else 'nm']), (name, why, j)
    return j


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
t('L2 の 赤は 判じない', 'PASS', red(1, 'L2'))
t('L2 の 値も 判じない', 'PASS', lambda r: r['runs'][1].update(L2=80.0))
t('L2＋session', 'FAIL', many(red(1, 'L2'), lambda r: (r['exc'].append('500 session not created'), r['runs'].pop())), why='exc 500')
t('session だけ（exc の 字は 見ない）', 'FAIL', lambda r: (r['exc'].append('500 session not created'), r['runs'].pop()), why='exc 500')
t('知らない 例外', 'FAIL', lambda r: r['exc'].append('timeout'))
t('知らない 赤', 'FAIL', red(3, 'pid-gone'))
t('便の 中の gi 越え', 'FAIL', gi('peak', 60.1))
t('gi ちょうど 10', 'PASS', gi('peak', 60.0))
t('gi の 山が 読めない', 'FAIL', gi('peak', None))
t('gi の 元が 読めない', 'FAIL', gi('fp0', None))
t('gi が err', 'FAIL', gi('x', {'err': 'null'}))
t('gi 越え＋gap', 'FAIL', many(gi('peak', 70.0), red(6, 'gap')))
t('走りが 足りない', 'FAIL', lambda r: r['runs'].pop(), why='走り 7/8')
t('走りが 0本', 'FAIL', lambda r: r['runs'].clear(), why='走り 0/8')
t('tailmed が 無い（赤 無し）', 'FAIL', lambda r: r['runs'][2].update(tailmed=None), why='run2-none:no-values')

# ---- 紙 v4.1（6晩＝10800・束・対照）
B = ['none', 'shadow'] * 3


def night(g=0.0, held=20.0, added=30.0, sp=0.0, n=20):
    # 6晩の 走り：none は 60／70（幅 sp）・影は none の 中央値 ＋held／＋added・2晩目→6晩目 に g 増える。1 tick＝0.01秒
    ts = [float(k) for k in range(109)]; rs = []
    for i, a in enumerate(B):
        d = [-sp / 2, 0, sp / 2][i // 2] if a == 'none' else 0
        R = {'i': i, 'arm': a, 'red': [], 'imax': 70.0 + (added if a == 'shadow' else 0), 'tailmed': 60.0 + d + (held if a == 'shadow' else 0)}
        R['tick_s'] = list(ts)
        R['S'] = [[18 + 18 * k / n, 60.0] for k in range(n)] + [[90 + 18 * k / n, 60.0 + (g if a == 'shadow' else 0)] for k in range(n)]
        rs.append(R)
    return {'runs': rs, 'exc': [], 'ticks': 10800, 'arms': list(B)}


def n6(name, want, f=lambda r: None, why=None, **k):
    return t(name, want, f, B, why, lambda: night(**k))


def empty(i, *w):  # i 本目で 止まった 走り（drive.py と 同じ＝値の 無い R が 残る）
    return lambda r: (r['runs'].__delitem__(slice(i, None)), r['runs'].append({'i': i, 'arm': B[i], 'red': list(w)}))


n6('6晩 良い', 'PASS')
n6('held 64', 'PASS', held=64.0)
n6('held 64.01', 'FAIL', held=64.01, why='arm-held 64.01')
n6('added 100', 'PASS', added=100.0)
n6('added 100.01', 'FAIL', added=100.01, why='arm-added 100.01')
j = n6('R1 だけの 越え＋gap', 'FAIL', red(1, 'gap'), held=50.0, sp=24.0, why='L1-held')
assert not any('arm-' in w for w in j['fail']) and j['L1']['held'] == 74.0, j
j = n6('腕 1本だけの 越え', 'FAIL', lambda r: r['runs'][3].update(tailmed=130.0), why='run3-shadow:arm-held 70.00')
assert not any('L1' in w for w in j['fail']), j
for tk in (None, 'x', 10799, 0):
    n6('ticks %r' % (tk,), 'FAIL', lambda r: r.update(ticks=tk), why='ticks')
n6('ticks が 無い', 'FAIL', lambda r: r.pop('ticks'), why='ticks None')
n6('窓が 9点', 'NOT-MEASURED', n=9, why='run1-shadow:win')
n6('窓が 10点', 'PASS', n=10)
n6('跡が 無い', 'FAIL', lambda r: r['runs'][1].pop('S'), why='run1-shadow:no-trace')
j = n6('1本の 中の 漏れは 記録だけ', 'PASS', g=60.0)
assert j['G'] == [60.0] * 3, j
n6('L2 の 赤だけ', 'PASS', red(1, 'L2'))
n6('起動 できず', 'NOT-MEASURED', empty(4, 'not-started'), why='走り 5/6')
n6('起動 できず で ない 空の R', 'FAIL', empty(4), why='run4-none:no-values')
n6('1本目で 起動 できず', 'NOT-MEASURED', empty(0, 'not-started'), why='L1')
n6('none が 1本だけ', 'NOT-MEASURED', empty(2, 'not-started'), why='L1')
n6('空の R＋exc', 'FAIL', many(empty(4), lambda r: r['exc'].append('500 session not created')), why='exc 500')


def p(name, want, files, why=None):
    j = pool([('f%d' % i, copy.deepcopy(r)) for i, r in enumerate(files)])
    assert j['verdict'] == want, (name, want, j)
    assert not why or any(why in w for w in j['fail'] + j['nm']), (name, why, j)
    return j


def cut(r, i, *w):  # i 本目に 値の 無い 腕
    r['runs'][i] = {'i': i, 'arm': B[i], 'red': list(w)}; return r


def gs(*g):
    r = night()
    for R, x in zip([R for R in r['runs'] if R['arm'] == 'shadow'], g):
        R['S'] = [[a, 60.0 + (x if a >= 90 else 0)] for a, b in R['S']]
    return r


assert p('束 6 ちょうど 32', 'PASS', [night(g=32.0), night(g=32.0)])['n'] == 6
p('束 6 32.01', 'FAIL', [night(g=32.01), night(g=32.01)], 'leak-med 32.01')
p('束 6 3本 越え・中央値 内', 'PASS', [gs(40, 40, 40), night(g=0.0)])
p('束 6 4本 越え', 'FAIL', [gs(40, 40, 40), gs(40, 0, 0)], 'leak-med')
assert p('束 5 越え', 'FAIL', [night(g=33.0), cut(night(g=33.0), 5, 'pid-pick')], 'leak-med')['n'] == 5
p('束 5 内', 'NOT-MEASURED', [night(), cut(night(), 5, 'pid-pick')], '5/6')
x = [night(), night(), cut(cut(night(), 5, 'pid-pick'), 3, 'same-proc')]
assert p('束 7 内', 'PASS', x)['n'] == 7
y = [gs(40, 40, 40), gs(0, 0, 0), cut(cut(gs(40, 0, 0), 5, 'pid-pick'), 3, 'same-proc')]
p('束 7 越え', 'FAIL', y, 'leak-med 40')
p('1本が FAIL なら 負け', 'FAIL', [night(), night(), night(held=70.0)], 'f2 run1-shadow:arm-held')
p('1800 が 混ざる', 'FAIL', [night(), night(), {**base(), 'arms': A}], 'ticks が 10800 で ない')
p('1本だけ', 'NOT-MEASURED', [night()], '1/2')
p('束 7 でも PASS の 走りが 1本', 'NOT-MEASURED', [night(), cut(night(), 5, 'pid-pick'), cut(night(), 5, 'pid-pick')], '1/2')


def c(name, want, r):
    j = control(copy.deepcopy(r)); assert j['verdict'] == want, (name, want, j)


bad = lambda **k: night(g=80.0, held=100.0, **k)
gap = lambda r: (r['runs'][1]['red'].append('gap'), r)[1]
low = lambda r, n: ([R.update(tailmed=80.0) for R in [R for R in r['runs'] if R['arm'] == 'shadow'][:n]], r)[1]
c('対照 漏れる', 'GOOD', bad())
c('対照 漏れる＋gap', 'GOOD', gap(bad()))
c('対照 2/3', 'GOOD', low(bad(), 1))
c('対照 1/3＋gap は 引き直せない', 'LOST', gap(low(bad(), 2)))
c('対照 held だけ', 'LOST', night(g=10.0, held=100.0))
c('対照 G だけ', 'LOST', night(g=80.0))
c('対照 2本', 'REPLACE', cut(bad(), 5, 'pid-pick'))
c('対照 2本とも held 内', 'LOST', cut(night(g=80.0), 5, 'pid-pick'))
c('対照 2本とも G 内', 'LOST', cut(night(g=10.0, held=100.0), 5, 'pid-pick'))
c('対照 1800', 'LOST', {**bad(), 'ticks': 1800})
print('judge_test ok')
