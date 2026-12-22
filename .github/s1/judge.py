# S1 の 判定（紙 reports/daikome_s1_L2_v4_1_gate_2026-12-22.md）＝drive.json の 中身だけで 決める（drive.py の 終わり と 手元の 読み直しが 同じ 物を 使う）
#   使い方: python3 judge.py <drive.json>...          1本ずつ・exit 0＝全部 PASS
#           python3 judge.py --pool <drive.json>...   G3 の 門（全部の 走りの 影の 腕を まとめて 漏れを 見る）
#           python3 judge.py --control <drive.json>   対照 C0（A だけの 木）＝GOOD／LOST／REPLACE
#   値が 在る 物は 全部 判じる・FAIL が 1つでも 在れば FAIL・NM は「まだ 足りない」だけ
import json, statistics, sys

NM = ('pid-pick', 'same-proc', 'gap', 'not-started')  # 測れない 種類（紙に 並べた 物だけ。win は ここで 数えて 足す）。ほかの 赤・exc は 全部 FAIL
GI, ADDED, HELD, LEAK, WIN, NIGHT6 = 10.0, 100.0, 64.0, 32.0, 10, 10800
med = statistics.median
has = lambda R: R.get('imax') is not None and R.get('tailmed') is not None


def grow(R):
    # G＝6晩目（tick 9000-10800）の 中央値 − 2晩目（1800-3600）の 中央値。tick_s は 100 tick ごと＋最後
    S, ts = R.get('S'), R.get('tick_s')
    if not S or not ts or len(ts) != NIGHT6 // 100 + 1:
        return None, 'no-trace'
    w = lambda a, b: [x[1] for x in S if x[1] is not None and ts[a // 100] <= x[0] < ts[b // 100]]
    a, b = w(1800, 3600), w(9000, 10800)
    if min(len(a), len(b)) < WIN:
        return None, 'win'
    return round(med(b) - med(a), 2), None


def arms_over(runs):
    # R2：影の 腕 1本ずつ、同じ 走りの none の 中央値との 差 [(R, added, held)]
    N = [R for R in runs if R['arm'] == 'none' and has(R)]
    if not N:
        return []
    I, T = med([R['imax'] for R in N]), med([R['tailmed'] for R in N])
    return [(R, round(R['imax'] - I, 2), round(R['tailmed'] - T, 2)) for R in runs if R['arm'] == 'shadow' and has(R)]


def judge(res, arms):
    fail, nm, L1, gi, G = [], [], None, [], []
    runs, ticks = res['runs'], res.get('ticks')
    if ticks not in (1800, NIGHT6):
        fail.append('ticks %r' % (ticks,))
    for R in runs:
        tag = 'run%d-%s:' % (R['i'], R['arm'])
        for w in R['red']:
            if w != 'L2':  # L2 は 記録だけ（紙 v4.1 Rule）
                (nm if w in NM else fail).append(tag + w)
        soft = any(w in NM for w in R['red'])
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
            if not any(s['s'] == 'gi' for s in R.get('steps') or []) and not R['red']:
                fail.append(tag + 'gi-none')
        elif not has(R):
            if not soft:
                fail.append(tag + 'no-values')
        elif R['arm'] == 'shadow' and ticks == NIGHT6:
            g, why = grow(R)
            if g is not None:
                G.append(g)
            else:
                (nm if why == 'win' else fail).append(tag + why)
    for w in res.get('exc') or []:
        fail.append('exc ' + w[:120])
    if 'none' in arms and 'shadow' in arms:
        N = [R for R in runs if R['arm'] == 'none' and has(R)]
        S = [R for R in runs if R['arm'] == 'shadow' and has(R)]
        if len(N) >= 2 and S:  # R1：赤に 関係なく 値の 在る 腕 全部で
            sI = max(R['imax'] for R in N) - min(R['imax'] for R in N)
            sT = max(R['tailmed'] for R in N) - min(R['tailmed'] for R in N)
            added = round(med([R['imax'] for R in S]) - med([R['imax'] for R in N]) + sI, 2)
            held = round(med([R['tailmed'] for R in S]) - med([R['tailmed'] for R in N]) + sT, 2)
            L1 = {'added': added, 'held': held, 'sIMAX': round(sI, 2), 'sTAIL': round(sT, 2)}
            if added > ADDED:
                fail.append('L1-added')
            if held > HELD:
                fail.append('L1-held')
        else:
            nm.append('L1 計算できず')
        for R, a, h in arms_over(runs):
            if a > ADDED:
                fail.append('run%d-shadow:arm-added %.2f' % (R['i'], a))
            if h > HELD:
                fail.append('run%d-shadow:arm-held %.2f' % (R['i'], h))
    if len(runs) != len(arms):
        (nm if runs and 'not-started' in runs[-1]['red'] else fail).append('走り %d/%d' % (len(runs), len(arms)))
    n = sum(1 for a in arms if a.startswith('kaku'))
    if len(gi) != n:
        nm.append('gi %d/%d' % (len(gi), n))
    v = 'FAIL' if fail else 'NOT-MEASURED' if nm else 'PASS'
    return {'verdict': v, 'fail': fail, 'nm': nm, 'L1': L1, 'gi': gi, 'G': G}


def leak(G):  # R3：中央値の 線は ここ 1か所だけ（G3 の 束 と C0 が 同じ 物を 使う）
    return round(med(G), 2) > LEAK if G else False


def pool(files):
    # files＝[(名, res)]。紙の 下で 作った G3 の 全部を 渡す
    J = [(n, r, judge(r, r['arms'])) for n, r in files]
    fail = ['%s %s' % (n, w) for n, r, j in J for w in j['fail']]
    fail += ['%s ticks が 10800 で ない' % n for n, r, j in J if r.get('ticks') != NIGHT6]
    fail += ['%s 腕の 並びが 違う' % n for n, r, j in J if r['arms'] != ['none', 'shadow'] * 3]
    G = [g for n, r, j in J for g in j['G']]
    if leak(G):
        fail.append('leak-med %.2f' % med(G))
    ok = sum(j['verdict'] == 'PASS' for n, r, j in J)
    nm = [] if ok >= 2 and len(G) >= 6 else ['PASS の 走り %d/2・影の 腕 %d/6' % (ok, len(G))]
    return {'verdict': 'FAIL' if fail else 'NOT-MEASURED' if nm else 'PASS', 'fail': fail, 'nm': nm, 'n': len(G),
            'medG': round(med(G), 2) if G else None, 'G': G, 'L1': [j['L1'] for n, r, j in J]}


def control(res):
    # C0：腕の 3本に 値と 両窓が 在れば 最終。足りない 時は、手元の 2本で もう 負けが 決まって いなければ 置き換え
    if res.get('ticks') != NIGHT6 or res['arms'] != ['none', 'shadow'] * 3:
        return {'verdict': 'LOST', 'why': 'ticks／腕'}
    O = {R['i']: h for R, a, h in arms_over(res['runs'])}
    full = [(O.get(R['i']), grow(R)[0]) for R in res['runs'] if R['arm'] == 'shadow' and has(R) and grow(R)[0] is not None]
    H = list(O.values()); G = [g for h, g in full]
    over = sum(h > HELD for h in H)
    out = {'held': H, 'G': G, 'medG': round(med(G), 2) if G else None}
    if len(full) >= 3:
        good = over >= 2 and leak(G) and judge(res, res['arms'])['verdict'] == 'FAIL'
        return {'verdict': 'GOOD' if good else 'LOST', **out}
    lost = len(H) - over >= 2 or sum(g <= LEAK for g in G) >= 2
    return {'verdict': 'LOST' if lost else 'REPLACE', **out}


if __name__ == '__main__':
    av = sys.argv[1:]; mode = av.pop(0) if av and av[0] in ('--pool', '--control') else None
    assert av, 'drive.json が 無い'
    F = []
    for f in av:
        res = json.load(open(f, encoding='utf-8'))
        if 'arms' not in res:  # 古い 記録（腕の 並びが 無い）＝走った 物から
            res['arms'] = [R['arm'] for R in res['runs']]
            res['exc'] = [w[4:] for w in res['red'] if w.startswith('exc ')]
        F.append((f[-60:], res))
    if mode == '--pool':
        out = [('pool', pool(F))]
    elif mode == '--control':
        assert len(F) == 1; out = [(F[0][0], control(F[0][1]))]
    else:
        out = [(n, judge(r, r['arms'])) for n, r in F]
    for n, j in out:
        print(n, json.dumps(j, ensure_ascii=False)[:3000])
    sys.exit(0 if all(j['verdict'] in ('PASS', 'GOOD') for n, j in out) else 1)
