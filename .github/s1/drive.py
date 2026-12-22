# S1a v6（C:/Users/zeroa/reports/daikome_s1a_v6_2026-12-21.md）：J4 が 足す メモリ を 6回の 走りで 測る
#   組＝none,shadow,none,shadow,none,shadow（none＝jusho の 5本 抜き・server の mode で 切り替え）
#   使い方: python3 drive.py <udid> <出す dir> <meta dir> <route.json>   exit 0＝全部 緑
import ctypes, json, os, statistics, subprocess, sys, threading, time, urllib.error, urllib.request
from judge import judge

UDID, OUT, MDIR, ROUTE = sys.argv[1:5]
WD = 'http://127.0.0.1:4444'
URL = 'http://127.0.0.1:8080/index.html'
# 12-22 L2 の 原因調べ（見るだけ・門でない・枝 s1-dx だけ）：葉の 読み直しの 段を 1つずつ 2000回 回す。u＝圧縮の 塊・i＝何回目
MEM = {
    'ctl': 'return Promise.resolve(new Uint8Array(u).length)',
    'cache': 'return caches.open("m").then(function(c){return c.match("https://jusho.cache/m/"+(i%200))}).then(function(r){return r.arrayBuffer()}).then(function(b){return b.byteLength})',
    'sha': 'return JushoIo.sha256(new Uint8Array(u)).then(function(h){return h.length})',
    'inf': 'return JushoIo.inflate(new Uint8Array(u)).then(function(b){return b.length})',
    'blob': 'return new Response(new Blob([new Uint8Array(u)])).arrayBuffer().then(function(b){return b.byteLength})',
    'wr': 'var ds=new DecompressionStream("deflate-raw"),w=ds.writable.getWriter(),e=function(){};w.write(new Uint8Array(u)).catch(e);w.close().catch(e);'
          'var rd=ds.readable.getReader(),n=0;return (function f(){return rd.read().then(function(x){if(x.done)return n;n+=x.value.length;return f()})})()',
    'wres': 'var ds=new DecompressionStream("deflate-raw"),w=ds.writable.getWriter(),e=function(){};w.write(new Uint8Array(u)).catch(e);w.close().catch(e);'
            'return new Response(ds.readable).arrayBuffer().then(function(b){return b.byteLength})',
    'js': 'return Promise.resolve(window.inflateRaw(new Uint8Array(u),1048576).length)',
    'arr': 'var a=new Int32Array(22000),b=new Int32Array(22000),c=new Int32Array(22000);a[i%9]=b[1]=c[2]=i;return Promise.resolve(a.length+b.length+c.length)',
}
ARMS = ['none', 'shadow', 'none', 'shadow', 'none', 'shadow', 'kaku', 'kaku']  # kaku＝見るだけ（L1 の 数には 入れない）
if os.environ.get('S1_ARMS'):
    ARMS = os.environ['S1_ARMS'].split(',')  # 紙 v5B G1＝kaku だけを 並べる
    assert all(a in ('none', 'shadow', 'kaku') or a[4:] in MEM for a in ARMS), ARMS
LAT, LNG = 43.0621, 141.3544  # 札幌の 真ん中
PREP, PICK_EVERY, CAP_S, HIT_S = 60, 120, 8 * 1048576, 15.0
lib = ctypes.CDLL('/usr/lib/libproc.dylib')
res = {'red': [], 'runs': [], 'ok': {}, 'arms': ARMS, 'exc': []}
route = json.load(open(ROUTE))
PATH = route['path']; NEWL = route['newLeaf']


def red(why):
    res['red'].append(why)


def fp4(pid):
    # rusage V4：current 72／interval max 280
    buf = (ctypes.c_uint8 * 512)()
    if lib.proc_pid_rusage(int(pid), 4, ctypes.byref(buf)) != 0:
        return None
    g = lambda o: int.from_bytes(bytes(buf[o:o + 8]), 'little') / 1048576
    return (g(72), g(280))


def wc_pids():
    o = subprocess.run(['pgrep', '-f', 'com.apple.WebKit.WebContent'], capture_output=True, text=True).stdout
    return set(int(x) for x in o.split())


def call(method, path, body=None, timeout=600):
    d = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(WD + path, data=d, method=method, headers={'Content-Type': 'application/json'})
    return json.loads(urllib.request.urlopen(r, timeout=timeout).read() or b'{}')


def srv():
    try:
        return json.load(open(OUT + '/server.json'))
    except Exception:
        return None


def med(a):
    return statistics.median(a) if a else None


NUDGE = 'var a=[];for(var i=0;i<40;i++)a.push(new Array(65536).fill(i));a=null;return 1'


def kaku_steps(R, bad, js, ajs, pid, arm):
    # 12-22 STEP A の 次（見るだけ・門でない）：kaku の 読みの 段ごとの 山を 分ける（J4 は off の まま・頁の 中で 同じ 関数を 直に 呼ぶ）
    #   段ごとに 山（interval max）を 0 に 戻して から 走らせ、山と 終わりの fp を 取る。捨てる 段は ごみ を 3回 作って 20秒 後の 中央値
    ban = json.load(open(os.path.join(MDIR, 'ban.json'), encoding='utf-8'))
    ksha = json.load(open(os.path.join(MDIR, 'sets', ban['set'] + '.json'), encoding='utf-8'))['files']['kaku.bin']
    A = 'var d=arguments[arguments.length-1],a0=arguments[0];'
    STEPS = [
        ('fetch', A + 'fetch("/jusho/f/"+a0).then(function(r){return r.arrayBuffer()}).then(function(b){window.__k=new Uint8Array(b);d({n:window.__k.length})},function(e){d({err:String(e)})})'),
        ('sha', A + 'JushoIo.sha256(window.__k).then(function(h){d({ok:h===a0})},function(e){d({err:String(e)})})'),
        ('gi', A + 'try{var g=JushoTile.giBin(window.__k);window.__g=g;d(g?{n:g.size,b:g.bytes,c:g.combos}:{err:"null"})}catch(e){d({err:String(e)})}'),
        ('gi2', A + 'try{var g=JushoTile.giBin(window.__k);window.__g2=g;d(g?{n:g.size}:{err:"null"})}catch(e){d({err:String(e)})}'),
        ('drop_k', A + 'window.__k=null;d({})'),
        ('drop_g', A + 'window.__g=null;window.__g2=null;d({})'),
    ]
    if os.environ.get('S1_ARMS'):
        STEPS = [x for x in STEPS if x[0] in ('fetch', 'sha', 'gi', 'gi2')]
    R['kaku_sha'] = ksha[:12]
    R['steps'] = []
    for name, src in STEPS:
        lib.proc_reset_footprint_interval(int(pid))
        b0 = fp4(pid)
        tr = []; halt = threading.Event()

        def fine(tr=tr, halt=halt):  # STEP H：2ms ごとの fp（山の 時刻）
            while not halt.is_set():
                q = fp4(pid)
                if q:
                    tr.append((time.time(), q[0]))
                time.sleep(0.002)
        ft = threading.Thread(target=fine, daemon=True) if os.environ.get('S1_ARMS') else None
        if ft:
            ft.start()
        t = time.time(); x = ajs(src, ksha); ms = round((time.time() - t) * 1000)
        if name.startswith('drop'):
            pts = []
            for k in range(20):
                if k < 3:
                    js(NUDGE)
                time.sleep(1)
                v = fp4(pid)
                if v:
                    pts.append(v[0])
            end = med(pts[-10:]) if pts else None
        else:
            time.sleep(3)
            end = (fp4(pid) or (None,))[0]
        halt.set()
        if ft:
            ft.join(2)
        v = fp4(pid)
        S = {'s': name, 'ms': ms, 'x': x, 'fp0': b0 and round(b0[0], 2), 'peak': v and round(v[1], 2),
             'end': end and round(end, 2)}
        if tr:
            has = isinstance(x, dict) and x.get('j0')
            z0 = x['j0'] / 1000 if has else t
            hi = max(tr, key=lambda q: q[1])
            S['tr'] = {'n': len(tr), 'gap': round(max([b[0] - a[0] for a, b in zip(tr, tr[1:])] or [0]) * 1000),
                       'max': round(hi[1], 2), 'at': round((hi[0] - z0) * 1000),
                       'js': x['j1'] - x['j0'] if has else None, 'pts': []}
            last = None
            for q in tr:  # 0.5MB 以上 動いた 点だけ 残す
                if last is None or abs(q[1] - last) >= 0.5:
                    S['tr']['pts'].append([round((q[0] - z0) * 1000), round(q[1], 1)]); last = q[1]
            S['tr']['pts'] = S['tr']['pts'][:400]
        R['steps'].append(S)
        if not isinstance(x, dict) or x.get('err') or (name == 'sha' and not x.get('ok')):
            bad('kaku-' + name); break
        if name == 'gi' and (S['fp0'] is None or S['peak'] is None):
            bad('gi-null')
    R['pagerr'] = js('return (window.__s1err||[]).slice(0,10)')
    if R['pagerr']:
        bad('page-err')
    cl = ajs('var d=arguments[arguments.length-1];localStorage.clear();caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))})'
             '.then(function(){return caches.keys()}).then(function(ks){d({ls:localStorage.length,c:ks.length})},function(e){d({err:String(e)})})')
    R['clean'] = cl
    if not cl or cl.get('ls') != 0 or cl.get('c') != 0:
        bad('clean')
    return pid


def mem_steps(R, bad, js, ajs, pid, arm):
    x = ajs('var d=arguments[arguments.length-1];var raw=new Uint8Array(90000);for(var i=0;i<raw.length;i++)raw[i]=Math.random()*11;'
            'new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer().then(function(b){window.__u=new Uint8Array(b);'
            'return caches.open("m").then(function(c){var q=Promise.resolve();for(let k=0;k<200;k++)q=q.then(function(){return c.put("https://jusho.cache/m/"+k,new Response(window.__u.slice()))});return q})})'
            '.then(function(){d({gz:window.__u.length})},function(e){d({err:String(e)})})')
    R['prep'] = x
    if arm == 'mem-js':  # 自前の ほどき（試作）を 頁に 置く
        js(open('.github/s1/inf.txt', encoding='utf-8').read().replace("typeof module!=='undefined'?module.exports:self", 'window') + ';return 1')
    if not isinstance(x, dict) or x.get('err'):
        bad('mem-prep'); return None
    time.sleep(5)
    lib.proc_reset_footprint_interval(int(pid))
    pts = [round(fp4(pid)[0], 2)]
    t = time.time()
    for k in range(8):
        x = ajs('var d=arguments[arguments.length-1],k0=arguments[0],u=window.__u,i=k0,z=0;var op=function(u,i){' + MEM[arm[4:]] + '};'
                '(function f(){if(i>=k0+250)return d({z:z});op(u,i).then(function(n){z+=n;i++;f()},function(e){d({err:String(e)})})})()', k * 250)
        if not isinstance(x, dict) or x.get('err'):
            R['mem_err'] = x; bad('mem-op'); break
        pts.append(round(fp4(pid)[0], 2))
    R['ms'] = round((time.time() - t) * 1000); R['last'] = x
    R['mem'] = pts
    idle = []
    for k in range(20):
        if k in (5, 6, 7):
            js(NUDGE)
        time.sleep(1)
        idle.append(round(fp4(pid)[0], 1))
    R['idle'] = idle; R['peak'] = round(fp4(pid)[1], 2)
    ajs('var d=arguments[arguments.length-1];localStorage.clear();caches.delete("m").then(d,d)')
    print(json.dumps({k: R[k] for k in ('i', 'arm', 'prep', 'ms', 'mem', 'idle', 'peak')}), flush=True)
    return pid


def one_run(i, arm, last_pid):
    R = {'i': i, 'arm': arm, 'red': []}
    res['runs'].append(R)
    bad = lambda w: R['red'].append(w)
    open(os.path.join(MDIR, 'mode'), 'w').write('none' if arm == 'none' else 'off')
    # 12-22 run 50834279156：1本目で safaridriver が Safari を 見つけられず 時間切れ（session not created）＝起動の 揺れ。
    # その 時だけ 30秒 待って 4回まで やり直す（before は 毎回 取り直す＝失敗で 立った WebContent を 新しい 物に 数えない）
    for k in range(4):
        before = wc_pids()
        try:
            s = call('POST', '/session', {'capabilities': {'alwaysMatch': {'browserName': 'Safari', 'platformName': 'iOS',
                     'safari:useSimulator': True, 'safari:deviceUDID': UDID}}}, timeout=300)
            break
        except urllib.error.HTTPError as e:
            body = e.read().decode(errors='replace')[:300]
            if k == 3 or 'session not created' not in body:
                raise urllib.error.HTTPError(e.url, e.code, body, e.headers, None)
            R.setdefault('session_retry', []).append(body[:120])
            time.sleep(30)
    sid = s['value']['sessionId']
    R['device'] = [s['value']['capabilities'].get('safari:deviceName'), s['value']['capabilities'].get('safari:platformVersion')]
    js = lambda src, *a: call('POST', f'/session/{sid}/execute/sync', {'script': src, 'args': list(a)})['value']
    ajs = lambda src, *a: call('POST', f'/session/{sid}/execute/async', {'script': src, 'args': list(a)})['value']
    try:
        call('POST', f'/session/{sid}/timeouts', {'script': 600000})
        s0 = srv() or {}
        call('POST', f'/session/{sid}/url', {'url': URL})
        t0 = time.time(); w = None
        while time.time() - t0 < 90:
            w = js('var J=window.JushoTsunagu,p=J&&J._one&&J._one();return {J:typeof J,run:!!(p&&p._ps.run),st:p&&p._ps.state,'
                   'biz:typeof Business,rs:document.readyState,wd:navigator.webdriver,'
                   'ls:Object.keys(localStorage).filter(function(k){return k==="jusho-shadow-cnt"||k==="jusho-f-lru"})}')
            if w['biz'] == 'object' and w['rs'] == 'complete' and (arm == 'none' or w['run']):
                break
            time.sleep(1)
        R['page'] = w
        if not w or w['biz'] != 'object' or w['rs'] != 'complete':
            bad('page'); return None
        if w['wd'] is not True:
            bad('webdriver')
        if w['ls']:
            bad('ls-left')  # 前の 走りの 片付けが 残った
        if arm == 'none':
            if w['J'] != 'undefined':
                bad('none-J')
        elif not w['run'] or w['st'] != 'off':
            bad('load-not-off'); return None
        js('performance.setResourceTimingBufferSize(100000);return 1')
        R['caches0'] = ajs('var d=arguments[arguments.length-1];caches.keys().then(d,function(e){d(["err:"+e])})')
        if R['caches0']:
            bad('caches-left')
        # pid＝この session で 新しく 出た WebContent 1本（v5#4 目印は 使わない）
        # 12-21 run 50826750068：1 session で WebContent が 2〜3本 立つ＝頁は 1本だけ 大きい物（>=30MB）。
        # 12-22 run 50838967340 実測：頁 48〜67MB・他 9.4〜17.1MB（10MB 以下 は 外れ）・他の 終わり 16.3〜16.4MB
        # ＝頁は >=30MB の 1本・他は 全部 <30MB。取り違えは 走りの 終わりに 他が 30MB 以上 なら 赤
        new = sorted(wc_pids() - before)
        fps = {p: (fp4(p) or (None,))[0] for p in new}
        R['pid_new'] = {str(p): v and round(v, 1) for p, v in fps.items()}
        big = [p for p, v in fps.items() if v is not None and v >= 30]
        others = [p for p in new if p not in big]
        if len(big) != 1 or any(fps[p] is None for p in others):
            bad('pid-pick'); return None
        pid = big[0]
        if pid == last_pid:
            bad('same-proc'); return None
        R['pid'] = pid
        time.sleep(10)
        ret = lib.proc_reset_footprint_interval(int(pid))
        v = fp4(pid)
        R['reset'] = {'ret': ret, 'fp': v and round(v[0], 2), 'imax': v and round(v[1], 2)}
        if ret != 0 or not v or abs(v[1] - v[0]) > 1.0:
            bad('reset'); return None
        if arm.startswith('mem-'):
            return mem_steps(R, bad, js, ajs, pid, arm)
        if arm.startswith('kaku'):
            return kaku_steps(R, bad, js, ajs, pid, arm)
        samples = []; stop = threading.Event()

        def sampler():
            nxt = time.time(); last = nxt
            while not stop.is_set():
                a = time.time(); r = fp4(pid)
                samples.append((round(a - t0, 3), r[0] if r else None, round((a - last) * 1000)))
                last = a; nxt += 0.3
                time.sleep(max(0, nxt - time.time()))
        th = threading.Thread(target=sampler, daemon=True); th.start()
        if arm == 'shadow':
            open(os.path.join(MDIR, 'mode'), 'w').write('shadow')
        r = ajs('var d=arguments[arguments.length-1];try{Business.start();}catch(e){return d({err:String(e)})}'
                'if(!window.JushoTsunagu)return d({none:1});var p=JushoTsunagu._one();var t=Date.now();'
                'p.read().then(function(){(function w(){if(p._ps.state==="shadow"||Date.now()-t>5000)return d({state:p._ps.state,ms:Date.now()-t});setTimeout(w,100)})()},function(e){d({err:String(e)})})')
        R['start'] = r
        R['fp_start'] = round((fp4(pid) or (0,))[0], 2)  # 12-22 P 印（見るだけ・門でない）
        if arm == 'shadow' and (not r or r.get('state') != 'shadow'):
            bad('not-shadow'); return None
        if arm == 'none' and (not r or not r.get('none')):
            bad('none-start')
        TICK = ('var d=arguments[arguments.length-1],a=arguments;try{Business.notifyRawGps(a[0],a[1],10)}catch(e){return d({err:String(e)})}'
                'if(!window.JushoTsunagu||JushoTsunagu._one()._ps.state!=="shadow")return setTimeout(function(){d({})},20);'
                'var s=JushoTsunagu._one()._inner._st;JushoTsunagu._one()._inner.tick().then(function(){d({gi:!!(s.ready&&s.ready.gi)})},function(e){d({err:String(e)})})')
        errs = 0; gi = False
        for k in range(PREP):
            x = ajs(TICK, LAT, LNG); errs += 1 if x.get('err') else 0; gi = gi or bool(x.get('gi'))
        R['c4_gi'] = gi
        R['fp_gi'] = round((fp4(pid) or (0,))[0], 2)
        if arm == 'shadow' and not gi:
            bad('C4-gi')
        js('Business.onTripStart(arguments[0],arguments[1],10);return 1', LAT, LNG)
        tick_at = []; picks = 0; cap_t = None; f0 = (srv() or {}).get('f_bytes', 0)
        CK = ('var d=arguments[arguments.length-1],ks=arguments[0];caches.open("jusho-f").then(function(c){'
              'return Promise.all(ks.map(function(k){return c.match(k).then(function(r){return !!r})}))}).then(d,function(e){d(["err:"+e])})')
        pend = {}; hit = {}
        for t, (la, ln) in enumerate(PATH):
            x = ajs(TICK, la, ln); errs += 1 if x.get('err') else 0
            tick_at.append(time.time())
            if arm == 'shadow':
                for L in NEWL:
                    if L['t'] == t:
                        pend[L['key']] = time.time()
                if (t + 1) % PICK_EVERY == 0:
                    js('JushoTsunagu.pick({lat:arguments[0],lng:arguments[1],acc:10,at:Date.now()});return 1', la, ln); picks += 1
                if cap_t is None and ((srv() or {}).get('f_bytes', 0) - f0) >= CAP_S:
                    cap_t = time.time()
                if pend and (t % 30 == 29 or t == len(PATH) - 1):
                    ks = list(pend)
                    got = ajs(CK, ks)
                    for kk, g in zip(ks, got if isinstance(got, list) else []):
                        if g is True:
                            hit[kk] = time.time() - pend[kk] <= HIT_S + 1.0; pend.pop(kk)
                        elif time.time() - pend[kk] > HIT_S:
                            hit[kk] = False; pend.pop(kk)
        tw = time.time() + HIT_S
        while arm == 'shadow' and pend and time.time() < tw:
            time.sleep(1); ks = list(pend); got = ajs(CK, ks)
            for kk, g in zip(ks, got if isinstance(got, list) else []):
                if g is True:
                    hit[kk] = time.time() - pend[kk] <= HIT_S + 1.0; pend.pop(kk)
        for kk in pend:
            hit[kk] = False
        time.sleep(3)
        # 12-22 run 50838967340：cap の 後の 点が 60 未満（走り 全体で 89〜115 点）。cap 後 120 点（cap の 窓 60＋尾 60 が 重ならない）まで
        # 走りを 止めた まま 測り続ける（最大 60秒・足りなければ 下で cap<60／tail で 赤）
        hold0 = time.time()
        while arm == 'shadow' and cap_t is not None and time.time() - hold0 < 60 and \
                sum(1 for x in list(samples) if x[1] is not None and x[0] + t0 >= cap_t) < 120:
            time.sleep(1)
        R['hold_s'] = round(time.time() - hold0, 1)
        stop.set(); th.join(2)
        v = fp4(pid)
        R['imax'] = v and round(v[1], 2)
        oend = {str(p): (fp4(p) or (None,))[0] for p in others}
        R['others_end'] = oend
        if any(e is not None and e >= 30 for e in oend.values()):
            bad('pid-other-grew')
        vals = [x[1] for x in samples if x[1] is not None]
        R['n'] = len(samples); R['none_n'] = len(samples) - len(vals)
        R['gap_max'] = max((x[2] for x in samples[1:]), default=None)
        R['tailmed'] = med(vals[-60:]) if len(vals) >= 60 else None
        if R['none_n'] or v is None:
            bad('pid-gone')
        if R['gap_max'] is None or R['gap_max'] > 1000:
            bad('gap')
        if R['tailmed'] is None:
            bad('tail<60')
        R['errs'] = errs
        R['pagerr'] = js('return (window.__s1err||[]).slice(0,10)')
        if errs or R['pagerr']:
            bad('page-err')
        # 12-22 実測：sentry の 2件は SDK 本体（browser.sentry-cdn.com）と sentry-config.js の 読み込み＝両腕 同じ。数えるのは 送り（ingest）だけ
        R['sentry_load'] = js('return performance.getEntriesByType("resource").filter(function(e){return /sentry/.test(e.name)}).map(function(e){return e.name.slice(0,80)})')
        R['sentry'] = js('return performance.getEntriesByType("resource").filter(function(e){return /ingest[^/]*sentry|sentry[^/]*\\/api\\/|envelope/.test(e.name)}).length')
        if R['sentry']:
            bad('sentry')
        R['jusho_res'] = js('return performance.getEntriesByType("resource").filter(function(e){return /jusho/.test(e.name)}).length')
        if arm == 'none' and R['jusho_res']:
            bad('none-jusho-res')
        s1 = srv() or {}
        R['srv'] = {k: (s1.get(k, 0) - s0.get(k, 0)) if isinstance(s1.get(k), int) else s1.get(k) for k in s1}
        if arm == 'shadow':
            if cap_t is None:
                bad('C5-cap')
            else:
                post = [x[1] for x in samples if x[1] is not None and x[0] + t0 >= cap_t][:60]
                R['capmed'] = med(post) if len(post) >= 60 else None
                if R['capmed'] is None:
                    bad('cap<60')
                else:
                    R['L2'] = round(R['tailmed'] - R['capmed'], 2) if R['tailmed'] is not None else None
                    if R['L2'] is None or R['L2'] > 8:
                        bad('L2')
            n_h = sum(1 for g in hit.values() if g)
            R['C2'] = {'n': len(NEWL), 'hit': n_h}
            if n_h < 0.9 * len(NEWL):
                bad('C2')
            c = js('try{return JSON.parse(localStorage.getItem("jusho-shadow-cnt"))}catch(e){return null}')
            # 12-22：乗車の 押し（onTripStart→_addrAtPress→pick・business.js:666）も 1回 数える＝n は picks+1
            R['C3'] = {'cnt': c, 'picks': picks, 'press': 1}
            if not c or c.get('n') != picks + 1:
                bad('C3')
            sv = R['srv']
            if not (sv.get('rw_a', 0) >= 1 and sv.get('rw_b', 0) >= 1 and sv.get('f_bad', 0) == 0 and sv.get('f_get', 0) >= 1):
                bad('server')
        else:
            if R['srv'].get('rw_none', 0) < 1:
                bad('none-rw')
        if (s1.get('other_jusho') or []) != (s0.get('other_jusho') or []):
            bad('other-jusho')
        # 12-22 P（見るだけ・門でない）：S1 赤 L1-held の 元を 分ける。JS で 数えた 持ち（葉＋頭／kaku の 索引）と、
        # J4 を 止めて 参照を 落とし ごみ を 作って 30秒 後の fp（none も 同じ ごみ 作り）＝残りが 参照 か GC の 返し 残り か
        try:
            R['P_acct'] = js('try{var o=JushoTsunagu._one(),st=o._inner._st,rd=st.ready;if(!rd)return {rd:0};var g=rd.gi&&rd.gi.gi,lv=0;'
                             'Object.keys(rd.prep||{}).forEach(function(k){lv+=rd.prep[k].leaf.size});'
                             'return {res:JushoSochi.resident(rd),gi_b:g?g.bytes:null,gi_n:g?g.size:null,gi_c:g?g.combos:null,pref:Object.keys(rd.prep||{}).length,leaves:lv}}'
                             'catch(e){return {err:String(e)}}') if arm == 'shadow' else None
            R['P_end'] = round((fp4(pid) or (0,))[0], 2)
            if arm == 'shadow':
                js('try{var o=JushoTsunagu._one();o._inner.stop();o._inner.off()}catch(e){};return 1')
            pts = []
            for k in range(30):
                if k < 3:
                    js('var a=[];for(var i=0;i<40;i++)a.push(new Array(65536).fill(i));a=null;return 1')
                time.sleep(1)
                v2 = fp4(pid)
                if v2:
                    pts.append(v2[0])
            R['P_drop'] = round(med(pts[-10:]), 2) if pts else None
        except Exception as e:
            R['P_err'] = repr(e)[:200]
        # 片付け（次の 走りの 前）＝localStorage と caches を 空に して 確かめる
        cl = ajs('var d=arguments[arguments.length-1];localStorage.clear();caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))})'
                 '.then(function(){return caches.keys()}).then(function(ks){d({ls:localStorage.length,c:ks.length})},function(e){d({err:String(e)})})')
        R['clean'] = cl
        if not cl or cl.get('ls') != 0 or cl.get('c') != 0:
            bad('clean')
        return pid
    finally:
        try:
            call('DELETE', f'/session/{sid}', timeout=30)
        except Exception:
            pass
        time.sleep(3)


try:
    last = None
    for i, arm in enumerate(ARMS):
        p = one_run(i, arm, last)
        if p:
            last = p
        json.dump(res, open(OUT + '/drive.json', 'w'), indent=1)
except Exception as e:
    body = ''
    try:
        body = e.read().decode()[:600]
    except Exception:
        pass
    res['exc'].append(repr(e)[:300] + ' ' + body)
finally:
    # 判定は judge.py（途中で 落ちても 走りごとの 赤と 揃った L1 を 必ず 見る）
    J = judge(res, ARMS)
    res['judge'] = J; res['ok'] = {'L1': J['L1']}
    res['red'] += J['fail'] + J['nm']
    json.dump(res, open(OUT + '/drive.json', 'w'), indent=1)
print(json.dumps(J, ensure_ascii=False)[:3000])
sys.exit(0 if J['verdict'] == 'PASS' else 1)
