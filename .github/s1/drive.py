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

    # N-3 page の pid（乱数で 埋めた 50MB）
    pids = wc_pids(); before = {p: fp(p) for p in pids}
    js('var b=new Uint8Array(50*1048576);for(var i=0;i<b.length;i+=65536)crypto.getRandomValues(b.subarray(i,i+65536));window.__s1blob=b;return b.length')
    time.sleep(2)
    after = {p: fp(p) for p in wc_pids()}
    rise = {p: round((after.get(p) or 0) - (before.get(p) or 0), 1) for p in after}
    hit = [p for p, d in rise.items() if d >= 40]
    res['ok']['pid'] = {'before': before, 'after': after, 'rise': rise, 'hit': hit}
    if len(hit) != 1:
        red('pid'); raise SystemExit
    PID = hit[0]
    js('window.__s1blob=null;return 1')

    samples = []; stop = threading.Event()

    def sampler():
        last = time.time()
        while not stop.is_set():
            a = time.time(); v = fp(PID); samples.append((round(a - t0, 3), v, round((a - last) * 1000)))
            last = a; time.sleep(0.25)
    th = threading.Thread(target=sampler, daemon=True); th.start()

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
            'var s=JushoTsunagu._one()._inner._st;var c0=s.center&&(s.center.lat+","+s.center.lng);var t=Date.now();'
            'JushoTsunagu._one()._inner.tick().then(function(){var c1=s.center&&(s.center.lat+","+s.center.lng);'
            'd({gi:!!(s.ready&&s.ready.gi),moved:c1!==c0,complete:!!s.complete,ms:Date.now()-t,busy:!!s.busy})},'
            'function(e){d({err:String(e)})})')
    # 準備（便の 外で kaku を 読む）
    prep = []
    for i in range(60):
        x = ajs(TICK, LAT, LNG); prep.append(x)
        if x.get('gi'):
            break
    res['ok']['prep'] = {'n': len(prep), 'last': prep[-1], 'ms_sum': sum(p.get('ms', 0) for p in prep)}
    if not prep[-1].get('gi'):
        red('prep-no-gi'); raise SystemExit
    # N-2 便の 中で 動かす（1歩 0.006度≒600m 北東）
    js('Business.onTripStart(arguments[0],arguments[1],10);return Business.jushoIdle().trip', LAT, LNG)
    fills = 0; ticks = []
    for i in range(NT):
        x = ajs(TICK, LAT + 0.006 * (i + 1), LNG + 0.006 * (i + 1)); ticks.append(x)
        if x.get('moved') and x.get('complete'):
            fills += 1
    res['ok']['n2'] = {'ticks': NT, 'fills': fills, 'ms_max': max(t.get('ms', 0) for t in ticks),
                       'errs': [t for t in ticks if t.get('err')][:3], 'busy': sum(1 for t in ticks if t.get('busy'))}
    if fills < NT * 0.9:
        red('n2-fills')
    stop.set(); th.join(2)
    vals = [v for _, v, _ in samples if v]
    res['ok']['mem'] = {'n': len(samples), 'max_mb': max(vals) if vals else None, 'last_mb': vals[-1] if vals else None,
                        'gap_ms_max': max(g for _, _, g in samples[1:]) if len(samples) > 1 else None}
    json.dump(samples, open(OUT + '/samples.json', 'w'))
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
