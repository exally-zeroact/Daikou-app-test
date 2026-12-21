# S1 の 判定（紙 reports/daikome_s1b_v5B_gate_2026-12-22.md）＝drive.json の 中身だけで 決める（drive.py の 終わり と 手元の 読み直しが 同じ 物を 使う）
#   使い方: python3 judge.py <drive.json>...   exit 0＝全部 PASS
#   FAIL が 1つでも 在れば FAIL（測れない 物が 一緒に 在っても 勝つ）。測れない＝下の NM の 物 だけの 時・走りが 足りない 時
import json, statistics, sys

NM = ('pid-pick', 'same-proc', 'gap')  # 測れない 種類（紙に 並べた 物だけ）。ほかの 赤は 全部 FAIL
GI, ADDED, HELD, L2 = 10.0, 100.0, 64.0, 8.0
med = statistics.median


def judge(res, arms):
    fail, nm, L1, gi = [], [], None, []
    runs = res['runs']
    for R in runs:
        tag = 'run%d-%s:' % (R['i'], R['arm'])
        for w in R['red']:
            (nm if w in NM else fail).append(tag + w)
        if R.get('L2') is not None and R['L2'] > L2 and 'L2' not in R['red']:
            fail.append(tag + 'L2')
        if R['arm'].startswith('kaku'):
            for s in R.get('steps') or []:
                if s['s'] != 'gi':
                    continue
                if s.get('fp0') is None or s.get('peak') is None or not isinstance(s.get('x'), dict) or s['x'].get('err'):
                    fail.append(tag + 'gi-null')
                    continue
                d = round(s['peak'] - s['fp0'], 2)
                gi.append(d)
                if d > GI:
                    fail.append(tag + 'gi %.2f' % d)
            if not any(s['s'] == 'gi' for s in R.get('steps') or []) and not R['red'] and R is not runs[-1]:
                fail.append(tag + 'gi-none')
    for w in res.get('exc') or []:
        (nm if 'session not created' in w else fail).append('exc ' + w[:120])
    if 'none' in arms and 'shadow' in arms:
        N = [R for R in runs if R['arm'] == 'none']
        S = [R for R in runs if R['arm'] == 'shadow']
        ok = lambda X, a: len(X) == arms.count(a) and all(R.get('imax') is not None and R.get('tailmed') is not None for R in X)
        if ok(N, 'none') and ok(S, 'shadow'):
            sI = max(R['imax'] for R in N) - min(R['imax'] for R in N)
            sT = max(R['tailmed'] for R in N) - min(R['tailmed'] for R in N)
            added = med([R['imax'] for R in S]) - med([R['imax'] for R in N]) + sI
            held = med([R['tailmed'] for R in S]) - med([R['tailmed'] for R in N]) + sT
            L1 = {'added': round(added, 2), 'held': round(held, 2), 'sIMAX': round(sI, 2), 'sTAIL': round(sT, 2)}
            if added > ADDED:
                fail.append('L1-added')
            if held > HELD:
                fail.append('L1-held')
        else:
            nm.append('L1 計算できず')
    if len(runs) != len(arms):
        nm.append('走り %d/%d' % (len(runs), len(arms)))
    n = sum(1 for a in arms if a.startswith('kaku'))
    if len(gi) != n:
        nm.append('gi %d/%d' % (len(gi), n))
    v = 'FAIL' if fail else 'NOT-MEASURED' if nm else 'PASS'
    return {'verdict': v, 'fail': fail, 'nm': nm, 'L1': L1, 'gi': gi}


if __name__ == '__main__':
    bad = 0
    for f in sys.argv[1:]:
        res = json.load(open(f, encoding='utf-8'))
        if 'arms' not in res:  # 古い 記録（腕の 並びが 無い）＝走った 物から
            res['arms'] = [R['arm'] for R in res['runs']]
            res['exc'] = [w[4:] for w in res['red'] if w.startswith('exc ')]
        j = judge(res, res['arms'])
        bad += j['verdict'] != 'PASS'
        print(f[-60:], json.dumps(j, ensure_ascii=False)[:900])
    sys.exit(1 if bad else 0)
