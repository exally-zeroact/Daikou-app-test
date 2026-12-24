// ============================================================
// 住所の 置き場の 繋ぎ（J4b2 v4・2026-12-21）＝バイトを 運ぶ だけ（確かめと 選びは 全部 jusho-sochi.js）
//   定め＝C:/Users/zeroa/reports/daikome_j4b2_v4_2026-12-21.md（要件2〜5）
//
// create(env) → {setMeta(set, meta), off(), tick(), onTrip(), hidden(), answer(sp), start(), stop(), _st}
//   env＝{fetch, caches, ls, now, setTimeout, clearTimeout, base, io, report(msg, tags), visible(), pos(), trip()}
//     pos()＝{lat, lng, at(ms)}（生の 位置・at が 60秒より 古い → 寄せ直さない）／trip()＝今の 便（無い＝null）
//   2 CACHE：箱 'jusho-f' 1つ。鍵＝https://jusho.cache/<fileSha>/<始め>-<長さ>（kaku＝<sha>/0-all）
//     値＝確かめ済みの バイトの new Response（206 は 入れない）。読み戻し → sochi で 確かめ直し → 悪い → 消して 取り直す
//     上限 40MB：超えたら 一番 前に 使った 葉の 鍵から 消す（使った 時は localStorage 'jusho-f-lru'）
//     一式が 変わる → 今の meta に 無い sha の 鍵を 消す（kaku は sha が 同じなら 残る）
//   3 FETCH：Range GET。206 で 本体の 長さ＝頼んだ 長さ の 時だけ（超えたら 読むのを やめる）。他 → why 'range'
//     同時に 4本まで。落ちた 所 → 30・60・120・300秒 待って もう一度（300秒が 上限）
//   4 SCHEDULE：見えている 間 5秒ごと。生の 位置が 60秒 以内 の 時だけ 中心に する。
//     中心から 500m 動いた・窓（±1.5km）に 無い 葉が 在る → 取り直す。kaku（5.1MB）は 便が 無い 時だけ 取って 読む。
//     kaku の 途中で 便が 始まる → やめる（AbortController＋世代）・便が 終わったら もう一度。隠れた → GET を 全部 やめる
//   5 SENTRY：'jusho-prepare-start'（その 一式で 最初の prepGi の 前）・'jusho-why'（why×一式×日 に 1回・ls）
//   ★送る 物 自体（Sentry へ）は J4c が report に 入れる★ ここは 呼ぶ だけ
// ============================================================
/* global module, require */
(function (root, factory) {
  'use strict';
  let api;
  if (typeof module !== 'undefined' && module.exports) {
    api = factory(require('./jusho-sochi.js'), require('./jusho-tile.js'));
    module.exports = api;
  } else {
    api = factory(root.JushoSochi, root.JushoTile);
    root.JushoTsunagu = api;
    // J4c：load の 後に 1回（DKConfig・Sentry は business.js より 後に 読まれる）
    if (root && typeof root.addEventListener === 'function' && root.document)
      root.addEventListener('load', function () {
        api.boot(root);
      });
  }
  api.__src = factory.toString();
})(typeof self !== 'undefined' ? self : this, function (S, TL) {
  'use strict';

  if (!S || typeof S.prepHdr !== 'function')
    throw new Error('jusho-tsunagu: jusho-sochi.js が 無い');
  if (!TL || typeof TL.leafRange !== 'function')
    throw new Error('jusho-tsunagu: jusho-tile.js が 無い');

  const CACHE = 'jusho-f';
  const KEY_HOST = 'https://jusho.cache/';
  const LRU_LS = 'jusho-f-lru';
  const WHY_LS = 'jusho-why-sent';
  const CAP_F = 40 * 1024 * 1024;
  const TICK = 5000;
  const FRESH = 60000;
  const MOVE = 500;
  const WIN_LA = 1348; // 1.5km ÷ 111.32km × 1e5（切り上げ）
  const RETRY = [30000, 60000, 120000, 300000];
  const MAXF = 4;
  const KAKU_MAX = 32 * 1024 * 1024;
  const OKURI_MA = 60000; // 送り直しは 60秒より 詰めない（P1a 要件6）
  const WHYS = ['pointer', 'run', 'hdr', 'sha', 'kaku', 'range', 'killed', 'throw', 'inflate'];

  function dist(a, b) {
    const R = 6371000;
    const r = Math.PI / 180;
    const dla = (b.lat - a.lat) * r;
    const dlo = (b.lng - a.lng) * r;
    const s =
      Math.sin(dla / 2) * Math.sin(dla / 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlo / 2) * Math.sin(dlo / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  // 窓（±1.5km）の 箱（1e-5 度の 整数）
  function winBox(q) {
    const c = Math.cos(((q.la / 1e5) * Math.PI) / 180);
    const d = Math.ceil(WIN_LA / Math.max(c, 0.1));
    return [q.la - WIN_LA, q.la + WIN_LA, q.lo - d, q.lo + d];
  }

  function ckey(sha, start, len) {
    return KEY_HOST + sha + '/' + start + '-' + len;
  }
  function keyParts(k) {
    const m = /^https:\/\/jusho\.cache\/([0-9a-f]{64})\/(\d+)-(\d+|all)$/.exec(String(k));
    if (!m) return null;
    return { sha: m[1], start: +m[2], len: m[3] === 'all' ? null : +m[3] };
  }
  function abortErr() {
    const e = new Error('aborted');
    e.name = 'AbortError';
    return e;
  }
  function dayOf(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  // 間隔の 見張り（時計が 戻っても 止まり続けない＝差の 大きさで 見る）
  function tooSoon(now, last, ms) {
    return typeof last === 'number' && Math.abs(now - last) < ms;
  }
  // why の 札（1日 1回）。札は 受かった（true の）後に、箱を 読み直して 足す。箱が 書けない → memory
  //   false の 後は 同じ事が 次に 起きた 時に また 送る（同じ why は 60秒より 詰めない）
  function whyGate(o) {
    let mem = {};
    const last = {};
    const nokosu = function (m, day) {
      const keep = {};
      for (const x of Object.keys(m || {})) if (x.slice(-day.length - 1) === '|' + day) keep[x] = 1;
      return keep;
    };
    // pub＝公開（set|at）
    return function (w, pub, send) {
      const now = o.now();
      const day = dayOf(now);
      const k = w + '|' + pub + '|' + day;
      if (mem[k] || (o.get(o.key) || {})[k]) return;
      if (tooSoon(now, last[k], OKURI_MA)) return;
      last[k] = now;
      send().then(function (ok) {
        if (ok !== true) return;
        mem = nokosu(mem, day);
        mem[k] = 1;
        const m = nokosu(o.get(o.key), day);
        m[k] = 1;
        o.set(o.key, m);
      });
    };
  }

  function create(env) {
    const io = env.io;
    const st = {
      set: null,
      at: null,
      meta: null,
      gen: 0,
      ready: null,
      ctl: null,
      kakuCtl: null,
      center: null,
      complete: false,
      busy: false,
      fail: {},
      started: {}, // 受かった 公開（set|at）
      prep: {}, // 準備を 始めた 公開（受かるまで tick が 送り直す）
      startAt: {},
      timer: null,
      lru: null,
    };
    const AC =
      env.AbortController || (typeof AbortController !== 'undefined' ? AbortController : null);
    const newCtl = function () {
      return AC
        ? new AC()
        : {
            signal: { aborted: false },
            abort: function () {
              this.signal.aborted = true;
            },
          };
    };
    st.ctl = newCtl();

    // ---------- 裏の 比べの 印（P2a・page が 渡す。無い＝今まで 通り）----------
    //   裏（shadow）の 間は 印を 持って いる 時だけ 仕事を する。on は 何も 見ない
    function kage() {
      return typeof env.kage === 'function' && env.kage() === true;
    }
    function yoi() {
      return !kage() || typeof env.motsu !== 'function' || env.motsu() === true;
    }
    function tomeru(w) {
      if (kage() && typeof env.tomeru === 'function') env.tomeru(w);
    }
    function pub() {
      return st.set + '|' + (st.at || '');
    }

    // ---------- 送り（5）----------
    // いつも Promise（true＝受かった）。投げない・待たない
    function report(msg, tags) {
      try {
        if (typeof env.report !== 'function') return Promise.resolve(false);
        return Promise.resolve(env.report(msg, tags || {})).catch(function () {
          return false;
        });
      } catch (e) {
        return Promise.resolve(false); // 送りが 落ちても 動きは 止めない
      }
    }
    function lsGet(k) {
      try {
        return env.ls ? JSON.parse(env.ls.getItem(k) || 'null') : null;
      } catch (e) {
        return null;
      }
    }
    function lsSet(k, v) {
      try {
        if (env.ls) env.ls.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* 一杯 → 黙る */
      }
    }
    const whyFuda = whyGate({ key: WHY_LS, get: lsGet, set: lsSet, now: env.now });
    function whyOnce(why) {
      const set = st.set;
      if (WHYS.indexOf(why) < 0 || !set) return;
      whyFuda(why, pub(), function () {
        return report('jusho-why', { 'jusho.why': why, 'jusho.set': set });
      });
    }
    // 準備を 始めた 知らせ：受かるまで、見えている 間の tick で 送り直す
    function startOnce() {
      const set = st.set;
      const k = pub();
      if (!set || !st.prep[k] || st.started[k]) return;
      const now = env.now();
      if (tooSoon(now, st.startAt[k], OKURI_MA)) return;
      st.startAt[k] = now;
      report('jusho-prepare-start', { 'jusho.set': set }).then(function (ok) {
        if (ok === true) st.started[k] = 1;
      });
    }

    // ---------- 箱（2）----------
    function lru() {
      if (!st.lru) {
        const m = lsGet(LRU_LS);
        st.lru = m && typeof m === 'object' ? m : {};
      }
      return st.lru;
    }
    function lruSave() {
      lsSet(LRU_LS, lru());
    }
    function touch(k, n) {
      const m = lru();
      m[k] = [env.now(), n != null ? n : m[k] ? m[k][1] : 0];
    }
    async function cOpen() {
      try {
        return env.caches ? await env.caches.open(CACHE) : null;
      } catch (e) {
        return null;
      }
    }
    async function cGet(k) {
      try {
        const c = await cOpen();
        if (!c) return null;
        const r = await c.match(k);
        if (!r) return null;
        const b = new Uint8Array(await r.arrayBuffer());
        touch(k, b.length);
        return b;
      } catch (e) {
        return null;
      }
    }
    async function cDel(k) {
      delete lru()[k];
      try {
        const c = await cOpen();
        if (c) await c.delete(k);
      } catch (e) {
        /* 消えなくても 次の 読み戻しで 確かめ直す */
      }
    }
    async function cPut(k, b) {
      try {
        const c = await cOpen();
        if (!c) return;
        await c.put(k, new Response(b, { status: 200 }));
        touch(k, b.length);
        await trim();
      } catch (e) {
        /* 入らなくても 答えは 出る（次も 網から） */
      }
    }
    // 40MB を 超えたら 一番 前に 使った 葉（始め>0）から 消す
    async function trim() {
      const m = lru();
      let n = 0;
      const leaves = [];
      for (const k of Object.keys(m)) {
        n += m[k][1] || 0;
        const p = keyParts(k);
        if (p && p.start > 0) leaves.push(k);
      }
      if (n > CAP_F) {
        leaves.sort(function (a, b) {
          return m[a][0] - m[b][0] || (a < b ? -1 : 1);
        });
        for (let i = 0; i < leaves.length && n > CAP_F; i++) {
          n -= m[leaves[i]][1] || 0;
          await cDel(leaves[i]);
        }
      }
      lruSave();
    }
    // 一式が 変わった：今の meta に 無い sha の 鍵を 消す
    async function cleanup(meta) {
      try {
        const keep = {};
        for (const nm of Object.keys(meta.files || {})) keep[meta.files[nm]] = 1;
        const c = await cOpen();
        const m = lru();
        if (c) {
          const ks = await c.keys();
          for (const r of ks) {
            if (!yoi()) return; // 裏で 印が 無い（隠れた・止まった）→ 残りは 次の 起動で
            const u = typeof r === 'string' ? r : r.url;
            const p = keyParts(u);
            if (!p || !keep[p.sha]) await cDel(u);
            else if (!m[u]) m[u] = [0, p.len || 0];
          }
        }
        for (const k of Object.keys(m)) {
          const p = keyParts(k);
          if (!p || !keep[p.sha]) delete m[k];
        }
        lruSave();
      } catch (e) {
        /* 消せなくても 鍵は sha で 分かれている */
      }
    }

    // ---------- 網（3）----------
    let inFlight = 0;
    const waitQ = [];
    function slot() {
      if (inFlight < MAXF) {
        inFlight++;
        return Promise.resolve();
      }
      return new Promise(function (r) {
        waitQ.push(r);
      });
    }
    function free() {
      const nx = waitQ.shift();
      if (nx) nx();
      else inFlight--;
    }
    async function readBody(res, max, signal) {
      if (!res.body || typeof res.body.getReader !== 'function') {
        const b = new Uint8Array(await res.arrayBuffer());
        return b.length > max ? null : b;
      }
      const rd = res.body.getReader();
      const parts = [];
      let n = 0;
      for (;;) {
        if (signal && signal.aborted) {
          try {
            rd.cancel();
          } catch (e) {
            /* */
          }
          throw abortErr();
        }
        const x = await rd.read();
        if (x.done) break;
        if (n + x.value.length > max) {
          try {
            rd.cancel();
          } catch (e) {
            /* */
          }
          return null;
        }
        parts.push(x.value);
        n += x.value.length;
      }
      const out = new Uint8Array(n);
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
      return out;
    }
    function cancelBody(res) {
      try {
        if (res && res.body && typeof res.body.cancel === 'function') res.body.cancel();
      } catch (e) {
        /* */
      }
    }
    // len＝null → 丸ごと（kaku・200）／len → Range（206 と 長さ だけ）
    async function get(url, start, len, signal) {
      await slot();
      try {
        if (signal.aborted) throw abortErr();
        const opt = { signal: signal, cache: 'no-store' };
        if (len != null) opt.headers = { Range: 'bytes=' + start + '-' + (start + len - 1) };
        const res = await env.fetch(url, opt);
        if (len != null) {
          if (res.status !== 206) {
            cancelBody(res);
            return { ok: false, why: 'range' };
          }
          const b = await readBody(res, len, signal);
          if (!b || b.length !== len) return { ok: false, why: 'range' };
          return { ok: true, bytes: b };
        }
        if (res.status !== 200) {
          cancelBody(res);
          return { ok: false, why: null };
        }
        const b = await readBody(res, KAKU_MAX, signal);
        if (!b) return { ok: false, why: 'kaku' };
        return { ok: true, bytes: b };
      } finally {
        free();
      }
    }
    function waiting(fk) {
      const f = st.fail[fk];
      return !!f && env.now() < f.at;
    }
    function markFail(fk) {
      const f = st.fail[fk] || { n: 0 };
      st.fail[fk] = { n: f.n + 1, at: env.now() + RETRY[Math.min(f.n, RETRY.length - 1)] };
    }

    // 裏の 時だけ：隠れた・止まった 後は バイトを 開かない
    function yameru(signal) {
      return kage() && (signal.aborted || !yoi());
    }
    // 裏の 時だけ：確かめの 中で 投げた → この 公開は この端末で 止める（やめた 後の 物は 数えない）
    function nageta(r, signal) {
      if (!r || r.why !== 'throw' || !kage()) return false;
      if (!signal.aborted) tomeru('throw');
      return true;
    }
    // 箱 → 確かめ（悪い → 消して 網）→ 網 → 確かめ → 箱へ。返り＝sochi の r か {ok:false, why|aborted|wait}
    async function obtain(sha, start, len, signal, check) {
      const k = ckey(sha, start, len == null ? 'all' : len);
      const cb = await cGet(k);
      if (cb) {
        if (yameru(signal)) return { ok: false, aborted: true };
        const r = await check(cb);
        if (nageta(r, signal)) return { ok: false, aborted: true };
        if (r && r.ok) return r;
        await cDel(k);
      }
      if (signal.aborted) return { ok: false, aborted: true };
      const url = env.base + sha;
      const fk = url + '#' + start;
      if (waiting(fk)) return { ok: false, wait: true };
      let g;
      try {
        g = await get(url, start, len, signal);
      } catch (e) {
        if (signal.aborted || (e && e.name === 'AbortError')) return { ok: false, aborted: true };
        markFail(fk);
        return { ok: false };
      }
      if (!g.ok) {
        markFail(fk);
        if (g.why) whyOnce(g.why);
        return g;
      }
      if (yameru(signal)) return { ok: false, aborted: true };
      const r = await check(g.bytes);
      if (nageta(r, signal)) return { ok: false, aborted: true };
      if (!r || !r.ok) {
        markFail(fk);
        if (r && r.why && r.why !== 'throw') whyOnce(r.why); // on の throw は 今まで 通り 送らない
        return r || { ok: false };
      }
      delete st.fail[fk];
      await cPut(k, g.bytes);
      return r;
    }

    // ---------- 読む（4）----------
    async function loadKaku() {
      const gen = st.gen;
      const ready = st.ready;
      const sha = st.meta.files['kaku.bin']; // S1b v5A：端末は 詰めた 形だけ（無い 一式＝kaku で 今の 道）
      if (!sha) {
        whyOnce('kaku');
        return;
      }
      st.prep[pub()] = 1;
      startOnce();
      const kc = newCtl();
      st.kakuCtl = kc;
      // fetch には 本物の signal（どちらで 止めても 切る）
      const real = newCtl();
      const link = function () {
        try {
          real.abort();
        } catch (e) {
          /* */
        }
      };
      if (kc.signal.addEventListener) kc.signal.addEventListener('abort', link);
      if (st.ctl.signal.addEventListener) st.ctl.signal.addEventListener('abort', link);
      const signal = real.signal;
      try {
        const r = await obtain(sha, 0, null, signal, function (b) {
          return S.prepGi(b, sha, io, { set: ready.set, gen: ready.gen });
        });
        if (signal.aborted || gen !== st.gen) return;
        if (r && r.ok) S.accept(ready, r);
      } finally {
        if (st.kakuCtl === kc) st.kakuCtl = null;
      }
    }

    async function fill(q, gen, signal) {
      const ready = st.ready;
      const meta = st.meta;
      const B = winBox(q);
      const ps = TL.needBox(ready.gi.gi, B);
      const keep = new Set();
      let missing = false;
      for (let k = 0; k < ps.length; k++) {
        const p = ps[k];
        const nm = 'tile-' + p + '.dkjt';
        const sha = meta.files[nm];
        const want = meta.hdr && meta.hdr[nm];
        if (!sha || !want) {
          whyOnce('hdr');
          missing = true;
          continue;
        }
        let pr = ready.prep[p];
        if (pr) touch(ckey(sha, 0, want.len));
        else {
          const r = await obtain(sha, 0, want.len, signal, function (b) {
            return S.prepHdr(p, b, want, io, { set: ready.set, gen: ready.gen });
          });
          if (gen !== st.gen) return false;
          if (!r || !r.ok || !S.accept(ready, r)) {
            missing = true;
            continue;
          }
          pr = r;
        }
        const lis = TL.leavesBox(pr.h, B);
        await Promise.all(
          lis.map(async function (li) {
            keep.add(p + ':' + li);
            const rg = TL.leafRange(pr.h, li);
            if (!rg) {
              missing = true;
              return;
            }
            if (pr.leaf.has(li)) {
              touch(ckey(sha, rg[0], rg[1]));
              return;
            }
            const r = await obtain(sha, rg[0], rg[1], signal, function (b) {
              return S.addLeaf(pr, li, b, io);
            });
            if (gen !== st.gen) return;
            if (!r || !r.ok || !S.accept(ready, r)) missing = true;
          })
        );
        if (gen !== st.gen) return false;
      }
      S.fit(ready, q, S.CAP, keep);
      lruSave();
      return !missing;
    }

    function abortAll() {
      try {
        st.ctl.abort();
      } catch (e) {
        /* */
      }
      st.ctl = newCtl();
    }
    function abortKaku() {
      if (st.kakuCtl) {
        try {
          st.kakuCtl.abort();
        } catch (e) {
          /* */
        }
        st.kakuCtl = null;
      }
    }

    async function tick() {
      if (!st.meta || !st.ready) return;
      if (!env.visible()) {
        hidden();
        return;
      }
      if (!yoi()) return; // 仕事が 無くても 印は 持つ
      startOnce();
      if (env.trip()) abortKaku();
      if (st.busy) return;
      st.busy = true;
      const gen = st.gen;
      try {
        if (!st.ready.gi) {
          if (env.trip()) return;
          await loadKaku();
          if (gen !== st.gen || !st.ready || !st.ready.gi) return;
          if (!yoi()) return;
        }
        const pos = env.pos();
        if (!pos || !Number.isFinite(pos.at) || env.now() - pos.at > FRESH) return;
        const q = S.qOf(pos);
        if (!q) return;
        const moved = !st.center || dist(st.center, pos) > MOVE;
        if (!moved && st.complete) return;
        const ok = await fill(q, gen, st.ctl.signal);
        if (gen !== st.gen) return;
        st.center = { lat: pos.lat, lng: pos.lng };
        st.complete = ok;
      } catch (e) {
        // 読めない＝not-ready＝今日の 住所（今の 本番の 道）。裏の 時は この 公開を 止める
        if (gen === st.gen && !(e && e.name === 'AbortError')) tomeru('throw');
      } finally {
        st.busy = false;
      }
    }

    function hidden() {
      abortKaku();
      abortAll();
    }
    function onTrip() {
      if (env.trip()) abortKaku();
    }

    function setMeta(set, meta, at) {
      if (!meta || meta.v !== 3 || typeof set !== 'string' || set === '' || !meta.files) {
        off();
        return false;
      }
      if (set === st.set && st.ready && !(kage() && st.at !== at)) {
        if (st.at !== at) {
          // on は 出し直し（at だけ）で 作り直さない。受かって いない 知らせは 新しい 公開で 続ける
          const mae = pub();
          st.at = at;
          if (st.prep[mae] && !st.started[mae]) {
            st.prep[pub()] = 1;
            st.startAt[pub()] = st.startAt[mae];
          }
        }
        return true;
      }
      abortKaku();
      abortAll();
      st.gen++;
      st.set = set;
      st.at = at;
      st.meta = meta;
      st.ready = S.newReady(set, st.gen);
      st.center = null;
      st.complete = false;
      st.fail = {};
      st.cleaning = cleanup(meta);
      return true;
    }
    function off() {
      abortKaku();
      abortAll();
      st.gen++;
      st.set = null;
      st.at = null;
      st.meta = null;
      st.ready = null;
      st.center = null;
      st.complete = false;
    }

    function answer(sp) {
      if (!st.ready || !yoi()) return { ok: false, why: 'not-ready' };
      return S.answer(sp, st.ready);
    }

    function loop() {
      if (st.stopped) return;
      st.timer = env.setTimeout(function () {
        tick().then(loop, loop);
      }, TICK);
    }
    function start() {
      st.stopped = false;
      if (!st.timer) loop();
    }
    function stop() {
      st.stopped = true;
      if (st.timer && env.clearTimeout) env.clearTimeout(st.timer);
      st.timer = null;
      hidden();
    }

    return {
      setMeta: setMeta,
      off: off,
      tick: tick,
      onTrip: onTrip,
      hidden: hidden,
      answer: answer,
      start: start,
      stop: stop,
      _st: st,
    };
  }

  // ============================================================
  // J4c v2（2026-12-21）＝画面の 1つ（page）。定め＝C:/Users/zeroa/reports/daikome_j4c_v2_2026-12-21.md
  //   要件1 pick(sp)＝同期。字は state 'on'・RUN6 一致・180秒 以内に 良く 読めた・答え ok・町 の 時だけ
  //     shadow＝数える（setTimeout 0）だけで null。他 → null（＝business は 今の 道）
  //   要件3 ban.json?t=今 を 始め・業務開始・見えている 間 60秒ごと → sets/<id>.json（sha256＝ban.metaSha）
  //     meta v3 だけ・meta.run＝端末の RUN6 → create の setMeta。読めない／古い → off
  //   要件5 送り＝P1a v5（SDK を 使わず 自分で 1通を 組む・札だけ・webdriver／DKConfig.ENV 無し → 送らない）
  // ============================================================
  const BAN_EVERY = 60000;
  const BAN_FRESH = 180000;
  const PAGE_TICK = 5000;
  const SUM_DAN = [20, 60, 200]; // 数の 送り＝越えた 一番 上の 段で 1通（値は 累計）
  const RUN6 = ['business', 'registry', 'kotae', 'tile', 'sochi', 'io'];
  const CNT_LS = 'jusho-shadow-cnt';
  const DAN_LS = 'jusho-shadow-dan';
  const IKI_LS = 'jusho-iki'; // 裏の 比べが 動いて いる 印 {k}
  const STOP_LS = 'jusho-stop'; // この 公開は この端末で 止めた {k, why}
  const SENT_LS = 'jusho-sent';
  const PWHY_LS = 'jusho-why-page';
  const DEV_LS = 'jusho-dev';
  const OKURI_KIRU = 10000;
  const OKURI_MSG = ['jusho-prepare-start', 'jusho-shadow-sum', 'jusho-why'];
  const OKURI_FUDA = [
    'jusho.set',
    'jusho.at',
    'jusho.run',
    'jusho.dev',
    'jusho.os',
    'jusho.why',
    'jusho.n',
    'jusho.throw',
    'jusho.diff',
    'jusho.town',
    'daikome.line',
  ];
  const ONCE = { 'jusho-prepare-start': 1 };

  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object')
      return (
        '{' +
        Object.keys(v)
          .sort()
          .map(function (k) {
            return JSON.stringify(k) + ':' + canon(v[k]);
          })
          .join(',') +
        '}'
      );
    return JSON.stringify(v);
  }
  function hexOf(buf) {
    const u = new Uint8Array(buf);
    let h = '';
    for (let i = 0; i < u.length; i++) h += (u[i] < 16 ? '0' : '') + u[i].toString(16);
    return h;
  }
  function sha256Hex(subtle, bytes) {
    return subtle.digest('SHA-256', bytes).then(hexOf);
  }
  function utf8(s) {
    return new TextEncoder().encode(s);
  }
  // 端末の RUN6（scripts/jusho-run.mjs runOfLoaded と 同じ 字）。どれか 無い → null
  function runOfPage(subtle, g) {
    const m = {
      business: g.Business,
      registry: g.DataRegistry,
      kotae: g.JushoKotae,
      tile: g.JushoTile,
      sochi: g.JushoSochi,
      io: g.JushoIo,
    };
    for (const k of RUN6) if (!m[k] || typeof m[k].__src !== 'string') return Promise.resolve(null);
    if (typeof m.kotae.__cutSrc !== 'string') return Promise.resolve(null);
    const src = {
      business: m.business.__src,
      registry: m.registry.__src,
      kotae: m.kotae.__src + '\0' + m.kotae.__cutSrc,
      tile: m.tile.__src,
      sochi: m.sochi.__src,
      io: m.io.__src,
    };
    return Promise.all(
      RUN6.map(function (k) {
        return sha256Hex(subtle, utf8(src[k]));
      })
    ).then(function (hs) {
      const r = {};
      RUN6.forEach(function (k, i) {
        r[k] = hs[i];
      });
      return r;
    });
  }
  function sameRun6(a, b) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Object.keys(a).length !== RUN6.length || Object.keys(b).length !== RUN6.length)
      return false;
    return RUN6.every(function (k) {
      return typeof a[k] === 'string' && a[k] === b[k];
    });
  }
  function osOf(nav) {
    const ua = (nav && nav.userAgent) || '';
    if (/Android/.test(ua)) return 'android';
    if (/iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)) return 'ios';
    return 'other';
  }

  // 送り（P1a v5・2026-12-25）。env＝{root, ls, now, rnd16()}
  //   定め＝C:/Users/zeroa/reports/daikome_shadow_p1a_okuri_v5_2026-12-25.md
  //   ★Sentry の SDK を 使わない★：SDK は 共通の 入れ物から user_id・console の 字・URL を 混ぜる。1通の 字を ここで 組む
  //   送る 物＝OKURI_MSG の 3つと OKURI_FUDA の 札だけ。timestamp は 書かない（受けた 時刻が 入る＝端末の 時計の ずれで 行が 落ちない）
  //   platform を 'javascript' に しない（受け口が IP を 1通に 書き足す）
  //   send は いつも Promise・投げない。true＝受け口が 200（1回だけの 札は「もう 受かっている」も true）
  function sender(env) {
    const g = env.root;
    const busy = {}; // 送っている 間の 重なり止め
    const mem = {}; // 箱が 書けない 時の「受かった」
    let memDev = null;
    let mate = null; // 429＝{at, ms}
    function lsGet(k) {
      try {
        return env.ls ? JSON.parse(env.ls.getItem(k) || 'null') : null;
      } catch (e) {
        return null;
      }
    }
    function lsSet(k, v) {
      try {
        if (env.ls) env.ls.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* 一杯 → 黙る（memory が 覚える） */
      }
    }
    // 端末の 番号：公開（set|at）ごとに 作り直す。箱が 無い → この頁の 間は 同じ 番号
    function dev(k) {
      const v = lsGet(DEV_LS);
      if (v && v.k === k && typeof v.d === 'string' && /^[0-9a-f]{16}$/.test(v.d)) return v.d;
      if (!memDev || memDev.k !== k) memDev = { k: k, d: env.rnd16() };
      lsSet(DEV_LS, memDev);
      return memDev.d;
    }
    function urlOf() {
      let dsn = typeof g.SENTRY_DSN === 'string' ? g.SENTRY_DSN : '';
      if (!dsn) {
        const el = g.document && g.document.querySelector('meta[name="sentry-dsn"]');
        dsn = (el && el.getAttribute('content')) || '';
      }
      if (!dsn) return null;
      const u = new URL(dsn);
      const id = u.pathname.replace(/^\/+|\/+$/g, '');
      if (u.protocol !== 'https:' || !u.username || !/^\d+$/.test(id)) return null;
      return (
        'https://' + u.host + '/api/' + id + '/envelope/?sentry_version=7&sentry_key=' + u.username
      );
    }
    function post(url, body) {
      return new Promise(function (done) {
        const c = typeof g.AbortController === 'function' ? new g.AbortController() : null;
        const t = g.setTimeout(function () {
          done(null);
          if (c) c.abort();
        }, OKURI_KIRU);
        const owari = function (r) {
          g.clearTimeout(t);
          done(r);
        };
        const o = {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: body,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
        };
        if (c) o.signal = c.signal;
        g.fetch(url, o).then(owari, function () {
          owari(null);
        });
      });
    }
    // msg＋札（数は 字に）。base＝{set, at, run}
    async function send(msg, tags, base) {
      let key = null;
      try {
        if (g.navigator && g.navigator.webdriver === true) return false;
        const C = g.DKConfig;
        const line = C && typeof C.ENV === 'string' ? C.ENV : '';
        if (!line || OKURI_MSG.indexOf(msg) < 0) return false;
        if (!base || !base.set || !base.at || !base.run) return false;
        const k = base.set + '|' + base.at;
        const once = ONCE[msg] ? msg + '|' + k : null;
        if (once && (mem[once] || (lsGet(SENT_LS) || {})[once])) return true;
        const now = env.now();
        if (mate && now >= mate.at && now - mate.at < mate.ms) return false;
        const url = urlOf();
        if (!url) return false;
        const b = msg + '|' + k + '|' + ((tags && tags['jusho.why']) || '');
        if (busy[b]) return false;
        busy[b] = 1;
        key = b;
        const all = Object.assign({}, tags, {
          'jusho.set': base.set,
          'jusho.at': base.at,
          'jusho.run': base.run,
          'jusho.dev': dev(k),
          'jusho.os': osOf(g.navigator),
          'daikome.line': line,
        });
        const t = {};
        for (const x of OKURI_FUDA) if (all[x] != null) t[x] = String(all[x]).slice(0, 80);
        const id = env.rnd16() + env.rnd16();
        const r = await post(
          url,
          [
            { event_id: id, sent_at: new Date(now).toISOString() },
            { type: 'event' },
            { event_id: id, platform: 'other', level: 'info', message: msg, tags: t },
          ]
            .map(function (x) {
              return JSON.stringify(x);
            })
            .join('\n')
        );
        if (r && r.status === 429) {
          const s = Number(r.headers && r.headers.get('retry-after'));
          mate = { at: env.now(), ms: s > 0 && isFinite(s) ? s * 1000 : OKURI_MA };
        }
        if (!r || r.status !== 200) return false;
        if (once) {
          mem[once] = 1;
          const sent = lsGet(SENT_LS) || {};
          sent[once] = env.now();
          lsSet(SENT_LS, sent);
        }
        return true;
      } catch (e) {
        return false;
      } finally {
        if (key) delete busy[key];
      }
    }
    return { send: send, _dev: dev };
  }

  // env＝{fetch, caches, ls, now, setTimeout, clearTimeout, subtle, host, visible(), idle(), today(sp), run, os, send(msg,tags,base), io}
  //   P2a（12-25・定め＝C:/Users/zeroa/reports/daikome_shadow_p2a1_tomaru_v6／p2a2_shirase_v6）裏は 自分で 止まる：
  //     見えて いる 間 印 jusho-iki を 持つ。印が 残ったまま 開いた＝落ちた → この 公開（set|at）は この端末で もう しない。投げた 時も 同じ
  //     裏は ios・android だけ・箱に 書けない 端末では しない。on の 道には 何も 足さない
  //   host＝<線の 倉庫>/storage/v1/object/public/jusho/ ・ idle()＝Business.jushoIdle()・today(sp)＝今の 道の 止まりの 字（無い＝null）
  function page(env) {
    const ps = {
      state: 'off',
      set: null,
      at: null,
      metaSha: null,
      goodAt: -Infinity,
      readAt: -Infinity,
      reading: null,
      run: env.run || null,
      runTag: null,
      active: false,
      timer: null,
      stopped: true,
      kage: false, // 読んだ ban が shadow
      held: null, // 持って いる 印の 公開
      satta: false, // pagehide の 後
      stop: null, // 止めた 公開（箱が 書けない 時も 効く）
      dan: null, // 受かった 数の 段
    };
    function base() {
      return ps.set && ps.at && ps.runTag ? { set: ps.set, at: ps.at, run: ps.runTag } : null;
    }
    const inner = create({
      fetch: env.fetch,
      caches: env.caches,
      ls: env.ls,
      now: env.now,
      setTimeout: env.setTimeout,
      clearTimeout: env.clearTimeout,
      AbortController: env.AbortController,
      base: env.host + 'f/',
      io: env.io,
      report: function (msg, tags) {
        return env.send(msg, tags, base());
      },
      visible: env.visible,
      pos: function () {
        const r = env.idle().raw;
        return r ? { lat: r.lat, lng: r.lng, at: r.t } : null;
      },
      trip: function () {
        return env.idle().trip ? true : null;
      },
      kage: function () {
        return ps.kage;
      },
      motsu: motsu,
      tomeru: tomeru,
    });
    function lsGet(k) {
      try {
        return env.ls ? JSON.parse(env.ls.getItem(k) || 'null') : null;
      } catch (e) {
        return null;
      }
    }
    function lsSet(k, v) {
      try {
        if (env.ls) env.ls.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* 黙る */
      }
    }
    // ---------- 裏の 印と 止まり（P2a-1）----------
    function koukai() {
      return ps.set && ps.at ? ps.set + '|' + ps.at : null;
    }
    function tomari(k) {
      if (ps.stop && ps.stop.k === k) return ps.stop;
      const v = lsGet(STOP_LS);
      return v && v.k === k ? v : null;
    }
    // 持って いる 時だけ 消す（まだ 見て いない 前の 印は 残す）
    function hanasu() {
      if (!ps.held) return;
      ps.held = null;
      try {
        env.ls.removeItem(IKI_LS);
      } catch (e) {
        /* 残る → 次の 起動で 止まる 側 */
      }
    }
    function motsu() {
      const k = koukai();
      if (!k || tomari(k)) return false;
      if (ps.satta || !env.visible()) return false;
      if (ps.held === k) return true;
      const m = lsGet(IKI_LS);
      if (m && m.k === k) {
        tomeru('killed');
        return false;
      }
      lsSet(IKI_LS, { k: k });
      const y = lsGet(IKI_LS);
      if (!y || y.k !== k) return false; // 箱が 書けない＝落ちた 事を 覚えられない → しない
      ps.held = k;
      return true;
    }
    function tomeru(w) {
      const k = koukai();
      if (!k) return;
      ps.stop = { k: k, why: w };
      lsSet(STOP_LS, ps.stop);
      goOff(null);
    }
    function setKage(v) {
      ps.kage = v;
      if (!v) hanasu();
    }
    const whyFuda = whyGate({ key: PWHY_LS, get: lsGet, set: lsSet, now: env.now });
    function why(w) {
      const k = koukai();
      if (!k) return;
      const b = base();
      whyFuda(w, k, function () {
        return Promise.resolve(env.send('jusho-why', { 'jusho.why': w }, b));
      });
    }
    function goOff(w) {
      if (w) why(w);
      ps.state = 'off';
      ps.metaSha = null;
      inner.off();
      hanasu();
    }
    // 裏で 印が 持てない → 今日の 住所のまま。止まりなら 読む 度に 知らせる（1日 1通）
    function motenai(t) {
      if (!ps.kage || motsu()) return false;
      goOff(null);
      ps.goodAt = t;
      const y = tomari(koukai());
      if (y) why(y.why === 'throw' ? 'throw' : 'killed');
      return true;
    }
    function getText(url, opt) {
      return env.fetch(url, opt).then(function (r) {
        if (r.status === 404) return { st: 404 };
        if (r.status !== 200) return { st: r.status };
        return r.arrayBuffer().then(function (b) {
          return { st: 200, bytes: new Uint8Array(b) };
        });
      });
    }
    async function readOnce() {
      const t = env.now();
      let r;
      try {
        r = await getText(env.host + 'ban.json?t=' + t, { cache: 'no-store' });
      } catch (e) {
        r = { st: 0 };
      }
      if (r.st === 404) {
        setKage(false);
        ps.set = null;
        ps.at = null;
        goOff(null);
        ps.goodAt = t;
        return;
      }
      if (r.st !== 200) {
        if (env.now() - ps.goodAt >= BAN_FRESH) goOff(null);
        return;
      }
      let ban = null;
      try {
        ban = JSON.parse(new TextDecoder().decode(r.bytes));
      } catch (e) {
        ban = null;
      }
      const okBan =
        ban && ban.v === 3 && (ban.state === 'off' || ban.state === 'shadow' || ban.state === 'on');
      if (!okBan) {
        setKage(false);
        goOff('pointer');
        ps.goodAt = t;
        return;
      }
      if (ban.state === 'off') {
        setKage(false);
        goOff(null);
        ps.goodAt = t;
        return;
      }
      if (
        typeof ban.set !== 'string' ||
        !/^[0-9a-f]{16}$/.test(ban.set) ||
        typeof ban.at !== 'string' ||
        !/^[0-9a-f]{64}$/.test(ban.metaSha || '')
      ) {
        setKage(false);
        goOff('pointer');
        ps.goodAt = t;
        return;
      }
      const ura = ban.state === 'shadow';
      if (ura && env.os !== 'ios' && env.os !== 'android') {
        setKage(false);
        goOff(null);
        ps.goodAt = t;
        return;
      }
      if (ban.set !== ps.set || ban.at !== ps.at) {
        // 裏だった → 新しい 一式を 読めるまで 答えも 数えも しない
        if (ps.state === 'shadow') {
          ps.state = 'off';
          if (ura) inner.off();
        }
        hanasu();
        ps.set = ban.set;
        ps.at = ban.at;
        ps.metaSha = null;
      }
      setKage(ura);
      if (motenai(t)) return;
      if (ps.metaSha === ban.metaSha && (ps.state === 'on' || ps.state === 'shadow')) {
        ps.state = ban.state;
        ps.goodAt = t;
        return;
      }
      let m;
      try {
        m = await getText(env.host + 'sets/' + ban.set + '.json');
      } catch (e) {
        m = { st: 0 };
      }
      if (m.st !== 200) {
        if (m.st === 0) {
          if (env.now() - ps.goodAt >= BAN_FRESH) goOff(null);
          return;
        }
        goOff('pointer');
        ps.goodAt = t;
        return;
      }
      let meta = null;
      try {
        if ((await sha256Hex(env.subtle, m.bytes)) !== ban.metaSha) throw new Error('sha');
        meta = JSON.parse(new TextDecoder().decode(m.bytes));
      } catch (e) {
        meta = null;
      }
      if (!meta || meta.v !== 3) {
        goOff('pointer');
        ps.goodAt = t;
        return;
      }
      if (!ps.run || !sameRun6(meta.run, ps.run)) {
        goOff('run');
        ps.goodAt = t;
        return;
      }
      if (motenai(t)) return; // 待って いる 間に 隠れた・止まった
      if (!inner.setMeta(ban.set, meta, ban.at)) {
        goOff('pointer');
        ps.goodAt = t;
        return;
      }
      ps.metaSha = ban.metaSha;
      ps.state = ban.state;
      ps.goodAt = t;
    }
    function read() {
      if (ps.reading) return ps.reading;
      ps.readAt = env.now();
      ps.reading = readOnce().then(
        function () {
          ps.reading = null;
        },
        function () {
          ps.reading = null;
        }
      );
      return ps.reading;
    }
    function fresh() {
      return env.now() - ps.goodAt < BAN_FRESH;
    }
    function count(sp, a, threw) {
      try {
        const k = ps.set + '|' + ps.at;
        let c = lsGet(CNT_LS);
        if (!c || c.k !== k) c = { k: k, n: 0, throw: 0, diff: 0, town: 0 };
        c.n++;
        if (threw || (a && a.ok === false && a.why === 'throw')) c.throw++;
        const town = a && a.ok === true && typeof a.town === 'string' && a.town ? a.town : null;
        if (town) {
          let today = null;
          try {
            today = env.today(sp);
          } catch (e) {
            today = null;
          }
          // 今の 道の 字が 在る 時だけ 比べる（town＝比べた 数＝割合の 分母）
          if (typeof today === 'string' && today) {
            c.town++;
            if (today !== town) c.diff++;
          }
        }
        lsSet(CNT_LS, c);
        sumOkuru(k, c);
      } catch (e) {
        /* 数えが 落ちても 黙る */
      }
    }
    function danOf(k) {
      if (ps.dan && ps.dan.k === k) return ps.dan.d;
      const v = lsGet(DAN_LS);
      return v && v.k === k && typeof v.d === 'number' ? v.d : 0;
    }
    function sumOkuru(k, c) {
      let d = 0;
      for (const x of SUM_DAN) if (c.n >= x) d = x;
      if (d <= danOf(k)) return;
      Promise.resolve(
        env.send(
          'jusho-shadow-sum',
          { 'jusho.n': c.n, 'jusho.throw': c.throw, 'jusho.diff': c.diff, 'jusho.town': c.town },
          base()
        )
      ).then(
        function (ok) {
          if (ok !== true || koukai() !== k || d <= danOf(k)) return;
          ps.dan = { k: k, d: d };
          lsSet(DAN_LS, ps.dan);
        },
        function () {
          /* 次の 押しで また 送る */
        }
      );
    }
    function pick(sp) {
      if (!sp) return null;
      const s = ps.state;
      if (s !== 'on' && s !== 'shadow') return null;
      if (!ps.run || !fresh()) return null;
      if (s === 'shadow') {
        // 影＝押した 時は 何も 足さない（答えと 数えは 後で）
        const q = Object.assign({}, sp);
        const k = koukai();
        env.setTimeout(function () {
          // 積んだ 後に 公開が 替わった・隠れた・止まった → 捨てる
          if (koukai() !== k || ps.state !== 'shadow' || !motsu()) return;
          let a0 = null;
          let t0 = false;
          try {
            a0 = inner.answer(q);
          } catch (e) {
            t0 = true;
          }
          count(q, a0, t0);
          if (t0 || (a0 && a0.ok === false && a0.why === 'throw')) tomeru('throw');
        }, 0);
        return null;
      }
      let a = null;
      let threw = false;
      try {
        a = inner.answer(sp);
      } catch (e) {
        threw = true;
      }
      if (threw || !a || a.ok !== true) return null;
      return typeof a.town === 'string' && a.town ? a.town : null;
    }
    function tick() {
      if (ps.stopped) return;
      try {
        if (ps.kage) motsu(); // 取り直す だけ。持てなくても ban の 読み直しは 止めない
      } catch (e) {
        /* 黙る */
      }
      try {
        const id = env.idle();
        const rose = !!id.active && !ps.active;
        ps.active = !!id.active;
        if (env.visible() && (rose || env.now() - ps.readAt >= BAN_EVERY)) read();
      } catch (e) {
        /* 黙る */
      }
    }
    function loop() {
      if (ps.stopped) return;
      ps.timer = env.setTimeout(function () {
        tick();
        loop();
      }, PAGE_TICK);
    }
    function start() {
      if (!ps.stopped) return read();
      ps.stopped = false;
      try {
        ps.active = !!env.idle().active;
      } catch (e) {
        ps.active = false;
      }
      inner.start();
      loop();
      return read();
    }
    function stop() {
      ps.stopped = true;
      if (ps.timer && env.clearTimeout) env.clearTimeout(ps.timer);
      ps.timer = null;
      inner.stop();
      hanasu();
    }
    function onVisible(v) {
      if (v) {
        ps.satta = false;
        if (ps.kage) motsu(); // 仕事が 始まる 前に 同期で
        inner.start();
        if (env.now() - ps.readAt >= BAN_EVERY) read();
      } else {
        inner.hidden();
        hanasu();
      }
    }
    function onPagehide() {
      ps.satta = true;
      inner.hidden();
      hanasu();
    }
    function onPageshow() {
      ps.satta = false;
      if (ps.kage) motsu();
    }
    function setRun(run) {
      ps.run = run || null;
      ps.runTag = null;
      if (!run) return Promise.resolve(null);
      return sha256Hex(env.subtle, utf8(canon(run))).then(function (h) {
        ps.runTag = h;
        return h;
      });
    }
    return {
      pick: pick,
      read: read,
      tick: tick,
      start: start,
      stop: stop,
      onVisible: onVisible,
      onPagehide: onPagehide,
      onPageshow: onPageshow,
      setRun: setRun,
      _ps: ps,
      _inner: inner,
    };
  }

  let pageOne = null;
  function pick(sp) {
    return pageOne ? pageOne.pick(sp) : null;
  }
  function rnd16(g) {
    const u = new Uint8Array(8);
    g.crypto.getRandomValues(u);
    return hexOf(u.buffer);
  }
  // 画面で 1回（load の 後）。要る 物が 無い → 何も しない（pick は null のまま）
  function boot(g) {
    try {
      if (pageOne) return pageOne;
      const B = g.Business;
      const C = g.DKConfig;
      const subtle = g.crypto && g.crypto.subtle;
      if (!B || typeof B.jushoIdle !== 'function' || !C || typeof C.SB_URL !== 'string' || !subtle)
        return null;
      if (!g.JushoIo || !g.caches || typeof g.fetch !== 'function') return null;
      const ls = g.localStorage;
      const now = function () {
        return Date.now();
      };
      const snd = sender({
        root: g,
        ls: ls,
        now: now,
        rnd16: function () {
          return rnd16(g);
        },
      });
      const af = B.__addressFormatter;
      const doc = g.document;
      const p = page({
        fetch: g.fetch.bind(g),
        caches: g.caches,
        ls: ls,
        now: now,
        setTimeout: g.setTimeout.bind(g),
        clearTimeout: g.clearTimeout.bind(g),
        AbortController: g.AbortController,
        subtle: subtle,
        io: g.JushoIo,
        host: C.SB_URL.replace(/\/+$/, '') + '/storage/v1/object/public/jusho/',
        visible: function () {
          return !doc || doc.visibilityState !== 'hidden';
        },
        idle: function () {
          return B.jushoIdle();
        },
        today: function (sp) {
          const r = af && af.chimeiAt ? af.chimeiAt(sp.lat, sp.lng) : null;
          return r && typeof r.s === 'string' ? r.s : null;
        },
        os: osOf(g.navigator),
        send: snd.send,
      });
      pageOne = p;
      if (typeof g.addEventListener === 'function') {
        g.addEventListener('pagehide', p.onPagehide);
        g.addEventListener('pageshow', p.onPageshow);
      }
      if (doc && doc.addEventListener)
        doc.addEventListener('visibilitychange', function () {
          p.onVisible(doc.visibilityState !== 'hidden');
        });
      runOfPage(subtle, g)
        .then(function (run) {
          return p.setRun(run);
        })
        .then(
          function () {
            p.start();
          },
          function () {
            /* RUN が 数えられない → off のまま */
          }
        );
      return p;
    } catch (e) {
      return null;
    }
  }

  return {
    v: 1,
    CACHE: CACHE,
    KEY_HOST: KEY_HOST,
    CAP_F: CAP_F,
    TICK: TICK,
    RETRY: RETRY,
    MAXF: MAXF,
    WHYS: WHYS,
    ckey: ckey,
    winBox: winBox,
    dist: dist,
    create: create,
    page: page,
    sender: sender,
    runOfPage: runOfPage,
    sameRun6: sameRun6,
    canon: canon,
    osOf: osOf,
    pick: pick,
    boot: boot,
    BAN_FRESH: BAN_FRESH,
    BAN_EVERY: BAN_EVERY,
    SUM_DAN: SUM_DAN,
    _reset: function () {
      pageOne = null;
    },
    _one: function () {
      return pageOne;
    },
  };
});
