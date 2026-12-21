# S1 試し走り（1経路）：シミュレータの Safari を safaridriver で 動かし、メモリを 数える
#   確かめる 3つ（S1a v2 叩き直し N-1〜N-3）：
#    N-1 自前の v3 meta で page が shadow／on に なり inner に meta が 入るか
#    N-2 _inner.tick を 待って 呼ぶと 埋めが 増えるか（数える 物＝_st.center が 動き complete の 回数）
#    N-3 乱数で 埋めた 50MB で page の pid が 1つに 決まるか
#   使い方: python3 drive.py <udid> <出す dir> <ticks>
import ctypes, json, subprocess, sys, threading, time, urllib.request

UDID, OUT, NT = sys.argv[1], sys.argv[2], int(sys.argv[3])
WD = 'http://127.0.0.1:4444'
res = {'ok': {}, 'red': []}
lib = ctypes.CDLL('/usr/lib/libproc.dylib')


def fp(pid):
    buf = (ctypes.c_uint8 * 512)()
    if lib.proc_pid_rusage(int(pid), 4, ctypes.byref(buf)) != 0:
        return None
    return int.from_bytes(bytes(buf[72:80]), 'little') / 1048576


def fp4(pid):
    # current / lifetime max / interval max（RUSAGE_INFO_V4 の 72・240・280）
    buf = (ctypes.c_uint8 * 512)()
    if lib.proc_pid_rusage(int(pid), 4, ctypes.byref(buf)) != 0:
        return None
    g = lambda o: int.from_bytes(bytes(buf[o:o + 8]), 'little') / 1048576
    return (g(72), g(240), g(280))


def wc_pids():
    o = subprocess.run(['pgrep', '-f', 'com.apple.WebKit.WebContent'], capture_output=True, text=True).stdout
    return [int(x) for x in o.split()]


def call(method, path, body=None, timeout=600):
    d = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(WD + path, data=d, method=method, headers={'Content-Type': 'application/json'})
    return json.loads(urllib.request.urlopen(r, timeout=timeout).read() or b'{}')


SID = None


def js(src, *args):
    return call('POST', f'/session/{SID}/execute/sync', {'script': src, 'args': list(args)})['value']


def ajs(src, *args):
    # src の 中で 最後の 引数 done(値) を 呼ぶ
    return call('POST', f'/session/{SID}/execute/async', {'script': src, 'args': list(args)})['value']


def red(why):
    res['red'].append(why)


def dump():
    json.dump(res, open(OUT + '/drive.json', 'w'), indent=1)


try:
    s = call('POST', '/session', {'capabilities': {'alwaysMatch': {'browserName': 'Safari', 'platformName': 'iOS',
         'safari:useSimulator': True, 'safari:deviceUDID': UDID}}}, timeout=300)
    SID = s['value']['sessionId']
    res['ok']['device'] = [s['value']['capabilities'].get('safari:deviceName'), s['value']['capabilities'].get('safari:platformVersion')]
    call('POST', f'/session/{SID}/timeouts', {'script': 600000})
    call('POST', f'/session/{SID}/url', {'url': 'http://127.0.0.1:8080/index.html'})
    t0 = time.time(); w = None
    while time.time() - t0 < 90:
        w = js('var p=window.JushoTsunagu&&JushoTsunagu._one&&JushoTsunagu._one();'
               'return {p:!!p, run:!!(p&&p._ps.run), st:p&&p._ps.state, wd:navigator.webdriver, biz:typeof Business}')
        if w['run']:
            break
        time.sleep(1)
    res['ok']['page'] = w
    if not w or not w['run']:
        red('page-run'); raise SystemExit
    if w['wd'] is not True:
        red('webdriver-not-true')

    js('performance.setResourceTimingBufferSize(100000);return 1')
    # S-7 Sentry＝page 側で 数える（resource の 名に sentry）＋DSN の 中身
    res['ok']['dsn'] = js('var m=document.querySelector("meta[name=sentry-dsn]");return m?m.getAttribute("content"):null')
    SEN = 'return performance.getEntriesByType("resource").filter(function(e){return /sentry/.test(e.name)}).length'

    # N-3＋S-2 page の pid（乱数で 埋めた 50MB）＋放した後に 戻るまで 待つ
    def pick(tag):
        pids = wc_pids(); before = {p: fp(p) for p in pids}
        js('var b=new Uint8Array(50*1048576);for(var i=0;i<b.length;i+=65536)crypto.getRandomValues(b.subarray(i,i+65536));window.__s1blob=b;return b.length')
        time.sleep(2)
        after = {p: fp(p) for p in wc_pids()}
        rise = {p: round((after.get(p) or 0) - (before.get(p) or 0), 1) for p in after}
        hit = [p for p, d in rise.items() if d >= 40]
        rec = {'before': before, 'after': after, 'rise': rise, 'hit': hit}
        res['ok']['pid_' + tag] = rec
        if len(hit) != 1:
            red('pid-' + tag); raise SystemExit
        pid = hit[0]; base = before.get(pid) or 0
        js('window.__s1blob=null;return 1')
        t1 = time.time(); back = None
        while time.time() - t1 < 30:
            v = fp(pid)
            if v is not None and v <= base + 5:
                back = round(time.time() - t1, 1); break
            time.sleep(0.5)
        rec['back_s'] = back; rec['back_mb'] = fp(pid)
        if back is None:
            red('blob-held-' + tag)
        return pid
    PID = pick('a')

    # S-1／S-6 採り方：次の 時刻まで 待つ・None は 赤・v4 の lifetime／interval max も 読む
    samples = []; stop = threading.Event(); serr = []

    def sampler():
        nxt = time.time(); last = nxt
        try:
            while not stop.is_set():
                a = time.time(); r = fp4(PID)
                samples.append((round(a - t0, 3), r[0] if r else None, round((a - last) * 1000), r[1] if r else None, r[2] if r else None))
                last = a; nxt += 0.25
                time.sleep(max(0, nxt - time.time()))
        except Exception as e:
            serr.append(repr(e)[:200])
    th = threading.Thread(target=sampler, daemon=True); th.start()
    ts = time.time()

    # N-1 業務開始 → ban を 読む → inner に meta
    r = ajs('var d=arguments[arguments.length-1];try{Business.start();}catch(e){return d({err:String(e)})}'
            'var p=JushoTsunagu._one();p.read().then(function(){var s=p._inner._st;'
            'd({state:p._ps.state,meta:!!s.meta,ready:!!s.ready,active:Business.jushoIdle().active})},function(e){d({err:String(e)})})')
    res['ok']['n1'] = r
    if not r or r.get('state') not in ('shadow', 'on') or not r.get('meta'):
        red('n1-meta'); raise SystemExit
    js('JushoTsunagu._one().stop();return 1')

    LAT, LNG = 43.0621, 141.3544  # 札幌の 真ん中（R1）
    TICK = ('var d=arguments[arguments.length-1];var a=arguments;Business.notifyRawGps(a[0],a[1],10);'
            'var F=function(){var n=0,b=0;performance.getEntriesByType("resource").forEach(function(e){if(/\\/jusho\\/f\\//.test(e.name)){n++;b+=(e.encodedBodySize||e.transferSize||0)}});return [n,b]};'
            'var s=JushoTsunagu._one()._inner._st;var c0=s.center&&(s.center.lat+","+s.center.lng);var t=Date.now();var f0=F();'
            'JushoTsunagu._one()._inner.tick().then(function(){var c1=s.center&&(s.center.lat+","+s.center.lng);var f1=F();'
            'd({gi:!!(s.ready&&s.ready.gi),moved:c1!==c0,complete:!!s.complete,ms:Date.now()-t,busy:!!s.busy,fn:f1[0]-f0[0],fb:f1[1]-f0[1]})},'
            'function(e){d({err:String(e)})})')
    prep = []
    for i in range(60):
        x = ajs(TICK, LAT, LNG); prep.append(x)
        if x.get('gi'):
            break
    res['ok']['prep'] = {'n': len(prep), 'last': prep[-1], 'ms_sum': sum(p.get('ms', 0) for p in prep)}
    if not prep[-1].get('gi'):
        red('prep-no-gi'); raise SystemExit
    # S-4 便の 中：範囲の 中を 往復（0.006度×10歩 行って 戻る を 3回＝60歩）→ わざと 範囲の 外（北緯 50 度）を 5歩
    js('Business.onTripStart(arguments[0],arguments[1],10);return Business.jushoIdle().trip', LAT, LNG)
    path = []
    for k in range(3):
        path += [(LAT + 0.006 * i, LNG + 0.006 * i, 'in') for i in range(1, 11)]
        path += [(LAT + 0.006 * i, LNG + 0.006 * i, 'in') for i in range(9, -1, -1)]
    path += [(50.0 + 0.01 * i, 141.0, 'out') for i in range(5)]
    ticks = []
    for la, ln, tag in path:
        x = ajs(TICK, la, ln); x['tag'] = tag; ticks.append(x)
    def cnt(tag):
        t = [x for x in ticks if x['tag'] == tag]
        return {'n': len(t), 'mc': sum(1 for x in t if x.get('moved') and x.get('complete')),
                'got': sum(1 for x in t if x.get('fn', 0) > 0), 'bytes': sum(x.get('fb', 0) for x in t),
                'ms_max': max(x.get('ms', 0) for x in t), 'errs': [x for x in t if x.get('err')][:3]}
    res['ok']['n2'] = {'in': cnt('in'), 'out': cnt('out'), 'seq': [[x.get('fn'), x.get('fb'), int(bool(x.get('moved') and x.get('complete')))] for x in ticks]}
    dur = time.time() - ts
    stop.set(); th.join(2)
    vals = [v for _, v, _, _, _ in samples if v]
    res['ok']['mem'] = {'n': len(samples), 'dur_s': round(dur, 2), 'none': sum(1 for x in samples if x[1] is None),
                        'max_mb': max(vals) if vals else None, 'last_mb': vals[-1] if vals else None,
                        'gap_ms_max': max(g for _, _, g, _, _ in samples[1:]) if len(samples) > 1 else None,
                        'life_max_last': samples[-1][3] if samples else None, 'intv_max_last': samples[-1][4] if samples else None,
                        'serr': serr, 'reset_fn': hasattr(lib, 'proc_reset_footprint_interval')}
    if not vals or res['ok']['mem']['none']:
        red('mem-none')
    json.dump(samples, open(OUT + '/samples.json', 'w'))
    res['ok']['sentry_page'] = js(SEN)
    # S-2 reload の 後 pid が 替わるか（古い pid が 生きているか）
    js('location.reload();return 1')
    time.sleep(8)
    old = PID; alive_before = fp(old)
    try:
        PID2 = pick('b')
        res['ok']['reload'] = {'old': old, 'new': PID2, 'same': PID2 == old, 'old_fp_after': alive_before, 'pids': wc_pids()}
    except SystemExit:
        res['ok']['reload'] = {'old': old, 'pick_failed': True, 'pids': wc_pids()}
except SystemExit:
    pass
except Exception as e:
    body = ''
    try:
        body = e.read().decode()[:600]
    except Exception:
        pass
    red('exc ' + repr(e)[:300] + ' ' + body)
finally:
    dump()
    if SID:
        try:
            call('DELETE', f'/session/{SID}', timeout=30)
        except Exception:
            pass
print(json.dumps(res)[:3000])
sys.exit(1 if res['red'] else 0)
