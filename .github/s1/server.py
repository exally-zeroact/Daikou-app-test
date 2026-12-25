# S1a v6：手元の 配り口（127.0.0.1:8080）。木は 書き換えない＝配る 時だけ 替える。<meta dir>/mode（none|off|shadow）で 組を 切り替える
#   none＝index.html から jusho の 5本を 抜く／off＝ban.json の state を off／shadow＝meta.mjs の まま。sw.js は 全部の 組で 404（両側 同じ・sw.js:130 の 先取りを 外す）
#   index.html の 頭に 頁の 失敗を 集める 1行（window.__s1err）を 足す
#   R-a index.html の sentry-dsn を 空に／R-c jusho-tsunagu.js の 数の 送り先（倉庫の 関数）を 手元へ＝倉庫に 書かない／R-b jusho-tsunagu.js の 住所の 置き場 を 手元へ（RUN6 の 外の ファイル）
#   /jusho/ban.json・/jusho/sets/<id>.json＝meta.mjs が 作った 物／/jusho/f/<sha>＝test の 倉庫へ 読むだけで 中継
#   他の /jusho/ と sentry 宛は 数えて 赤の 元に する。使い方: python3 server.py <木> <meta dir> <log json>
import http.server, json, os, sys, threading, urllib.request, urllib.error

ROOT, MDIR, LOG = sys.argv[1], sys.argv[2], sys.argv[3]
UP = 'https://khawdrnvssdenumbiwfg.supabase.co/storage/v1/object/public/jusho/f/'
HOST_OLD = "C.SB_URL.replace(/\\/+$/, '') + '/storage/v1/object/public/jusho/'"
HOST_NEW = "'http://127.0.0.1:8080/jusho/'"
RPC_OLD = "moto + '/rest/v1/rpc/dk_jusho_kage_ireru'"
RPC_NEW = "'http://127.0.0.1:8080/okuri'"
DSN_OLD = 'content="https://775d00adba8a9e571066831320e8d6dc@o4511406201634816.ingest.us.sentry.io/4511406221885440"'
st = {'rw_err': 0, 'rw_none': 0, 'sw404': 0, 'rw_a': 0, 'rw_b': 0, 'rw_c': 0, 'okuri': 0, 'f_get': 0, 'f_bytes': 0, 'f_bad': 0, 'ban': 0, 'sets': 0, 'other_jusho': [], 'sentry': 0}
lock = threading.Lock()


JUSHO5 = ['jusho-kotae', 'jusho-tile', 'jusho-io', 'jusho-sochi', 'jusho-tsunagu']
ERRJS = ('<script>window.__s1err=[];addEventListener("error",function(e){__s1err.push(String(e.message||e.type).slice(0,120))});'
         'addEventListener("unhandledrejection",function(e){__s1err.push("rej:"+String(e.reason).slice(0,120))});</script>')


def mode():
    try:
        return open(os.path.join(MDIR, 'mode'), encoding='utf-8').read().strip()
    except Exception:
        return 'off'


def save():
    with lock:
        json.dump(st, open(LOG, 'w'))


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def body(self, code, b, ctype, extra=None):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(b)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        p = self.path.split('?')[0]
        if 'sentry' in self.headers.get('Host', ''):
            st['sentry'] += 1
        if p.startswith('/jusho/'):
            return self.jusho(p[len('/jusho/'):])
        if p in ('/', '/index.html'):
            t = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
            if DSN_OLD in t:
                st['rw_a'] += 1
                t = t.replace(DSN_OLD, 'content=""', 1)
            if '<head>' in t:
                st['rw_err'] += 1
                t = t.replace('<head>', '<head>' + ERRJS, 1)
            if mode() == 'none':
                n0 = len(t)
                for j in JUSHO5:
                    t = t.replace('<script src="js/' + j + '.js"></script>', '', 1)
                if 'js/jusho-' not in t and len(t) < n0:
                    st['rw_none'] += 1
            save()
            return self.body(200, t.encode('utf-8'), 'text/html; charset=utf-8')
        if p == '/js/jusho-tsunagu.js':
            t = open(os.path.join(ROOT, 'js/jusho-tsunagu.js'), encoding='utf-8').read()
            if t.count(HOST_OLD) == 1:
                st['rw_b'] += 1
                t = t.replace(HOST_OLD, HOST_NEW, 1)
            if t.count(RPC_OLD) == 1:
                st['rw_c'] += 1
                t = t.replace(RPC_OLD, RPC_NEW, 1)
            save()
            return self.body(200, t.encode('utf-8'), 'application/javascript; charset=utf-8')
        if p == '/sw.js':
            st['sw404'] += 1; save()
            return self.body(404, b'', 'text/plain')
        if mode() == 'none' and p.startswith('/js/jusho-'):
            with lock:
                st['other_jusho'].append('none:' + p[:60])
            save()
            return self.body(404, b'', 'text/plain')
        return super().do_GET()

    def do_POST(self):
        self.rfile.read(int(self.headers.get('Content-Length') or 0))
        if self.path != '/okuri':
            return self.body(404, b'', 'text/plain')
        with lock:
            st['okuri'] += 1
        save()
        return self.body(200, b'false', 'application/json')

    def jusho(self, rest):
        if rest == 'ban.json':
            st['ban'] += 1; save()
            b = json.load(open(os.path.join(MDIR, 'ban.json'), encoding='utf-8'))
            if mode() != 'shadow':
                b['state'] = 'off'
            return self.body(200, json.dumps(b).encode('utf-8'), 'application/json')
        if rest.startswith('sets/') and rest.endswith('.json'):
            f = os.path.join(MDIR, 'sets', os.path.basename(rest))
            if os.path.exists(f):
                st['sets'] += 1; save()
                return self.body(200, open(f, 'rb').read(), 'application/json')
        if rest.startswith('f/') and len(rest) == 66:
            lf = os.path.join(MDIR, 'f', os.path.basename(rest))  # meta.mjs が 作った kaku.bin
            if os.path.exists(lf):
                b = open(lf, 'rb').read()
                with lock:
                    st['f_get'] += 1; st['f_bytes'] += len(b)
                save()
                return self.body(200, b, 'application/octet-stream')
            req = urllib.request.Request(UP + rest[2:])
            if self.headers.get('Range'):
                req.add_header('Range', self.headers['Range'])
            try:
                r = urllib.request.urlopen(req, timeout=60)
                b, code, hd = r.read(), r.status, r.headers
            except urllib.error.HTTPError as e:
                b, code, hd = e.read(), e.code, e.headers
            with lock:
                st['f_get'] += 1; st['f_bytes'] += len(b)
                if code not in (200, 206): st['f_bad'] += 1
            save()
            ex = {}
            if hd.get('Content-Range'): ex['Content-Range'] = hd['Content-Range']
            return self.body(code, b, hd.get('Content-Type', 'application/octet-stream'), ex)
        with lock:
            st['other_jusho'].append(rest[:80])
        save()
        return self.body(404, b'', 'text/plain')


save()
http.server.ThreadingHTTPServer(('127.0.0.1', 8080), H).serve_forever()
