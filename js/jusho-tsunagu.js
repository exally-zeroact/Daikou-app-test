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
//   5 知らせ：'jusho-prepare-start'（その 一式で 最初の prepGi の 前）・'jusho-why'（why×一式×日 に 1回・ls）
//   ★送る 物 自体（自分の 倉庫へ）は sender が report に 入れる★ ここは 呼ぶ だけ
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
    // J4c：load の 後に 1回（DKConfig は business.js より 後に 読まれる）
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
  const PAIR_KEY = KEY_HOST + 'meta/pair';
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
    const fuda = function (k, day) {
      mem = nokosu(mem, day);
      mem[k] = 1;
      const m = nokosu(o.get(o.key), day);
      m[k] = 1;
      o.set(o.key, m);
    };
    // pub＝公開（set|at）
    const gate = function (w, pub, send) {
      const now = o.now();
      const day = dayOf(now);
      const k = w + '|' + pub + '|' + day;
      if (mem[k] || (o.get(o.key) || {})[k]) return;
      if (tooSoon(now, last[k], OKURI_MA)) return;
      last[k] = now;
      send().then(function (ok) {
        if (ok === true) fuda(k, day);
      });
    };
    // 別の 道（記録の pend）で もう 受かった → その 日の 分は 済み
    gate.sumi = function (w, pub, now) {
      const day = dayOf(now);
      fuda(w + '|' + pub + '|' + day, day);
    };
    return gate;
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
            if (u === PAIR_KEY) continue; // 最後の 良い 札と 一式（A1 S1）は 掃除の 外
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
    async function obtain(sha, start, len, signal, check, hakoDake) {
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
      // A1 S7 乗車中の kaku は この端末の 箱から だけ（網へは 行かない・失敗にも 数えない）
      if (hakoDake && env.trip()) return { ok: false, wait: true };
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
      if (!env.trip()) {
        st.prep[pub()] = 1;
        startOnce();
      }
      const kc = newCtl();
      st.kakuCtl = kc;
      st.kakuHako = !!env.trip();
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
        const r = await obtain(
          sha,
          0,
          null,
          signal,
          function (b) {
            return S.prepGi(b, sha, io, { set: ready.set, gen: ready.gen });
          },
          true
        );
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
      if (env.trip() && !st.kakuHako) abortKaku(); // 箱から 読んで いる 分は 切らない
      if (st.busy) return;
      st.busy = true;
      const gen = st.gen;
      try {
        if (!st.ready.gi) {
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
  //   要件1 pick(sp)＝同期。字は state 'on'・RUN6 一致・最後の 良い 読みが 寿命の 内（A1 S3）・答え ok・町 の 時だけ
  //     shadow＝数える（setTimeout 0）だけで null。他 → null（＝business は 今の 道）
  //   要件3 ban.json?t=今 を 始め・業務開始・見えている 間 60秒ごと → sets/<id>.json（sha256＝ban.metaSha）
  //     meta v3 だけ・meta.run＝端末の RUN6 → create の setMeta。読めない／古い → off
  //   要件5 送り＝K1b v2（自分の 倉庫の 関数へ・11個だけ・webdriver／DKConfig の 向き先 無し → 送らない）
  // ============================================================
  const BAN_EVERY = 60000;
  // A1（2027-01-01）圏外でも 最後の 良い 札で 続ける。定め＝reports/daikome_kengai_A1_v3_2027-01-01.md
  const IKI_URA = 72 * 3600000; // 裏の 寿命
  const IKI_OMOTE = 48 * 3600000; // 表の 寿命。切れる 前に 始めた 業務は 終わりまで・長くて IKI_NOBI 足す
  const IKI_NOBI = 24 * 3600000;
  const TOKEI_MODORI = 10 * 60000; // 時計が これより 戻った → 使わない
  const YOMI_KIRU = 10000; // ban／sets の 網と 箱の 読みの 切れ
  const PAIR_KAKU = 10 * 60000; // 同じ 札の t を 箱へ 書き直す 間（寿命は 短い 側へ だけ ずれる）
  const PAGE_TICK = 5000;
  // A2a（2027-01-01）数は 公開ごとの 記録に 持ち、つながった 時に 送る。定め＝reports/daikome_kengai_A2a_v11_2027-01-01.md
  const OKURI_KAN = 30 * 60000; // start と 数を 送る 間（最初の 良い 読み・online の 後は すぐ）
  const KIROKU_MAX = 4; // 今の 公開＋古い 3つ
  const KOTOWARI = 3; // 古い 記録は 倉庫に 3回 断られたら 捨てる
  const PEND = ['killed', 'throw'];
  const RUN6 = ['business', 'registry', 'kotae', 'tile', 'sochi', 'io'];
  const KIROKU_LS = 'jusho-kazu'; // 公開ごとの 記録 [{k, run, dev, start, pend, seen, no, sum}]
  const CNT_LS = 'jusho-shadow-cnt'; // 前の 形（引き継いだら 消す・N5）
  const DAN_LS = 'jusho-shadow-dan';
  const IKI_LS = 'jusho-iki'; // 裏の 比べが 動いて いる 印 {k, run, t, p}（p＝書いた 頁・前の 形は {k} だけ）
  const TAMESHI_LS = 'jusho-tameshi'; // 箱に 書けるかの 試し（すぐ 消す）
  const STOP_LS = 'jusho-stop'; // この 公開は この端末で 止めた {k, why}
  const SENT_LS = 'jusho-sent';
  const PWHY_LS = 'jusho-why-page';
  const DEV_LS = 'jusho-dev';
  const OKURI_KIRU = 10000;
  const OKURI_MSG = {
    'jusho-prepare-start': 'start',
    'jusho-shadow-sum': 'sum',
    'jusho-why': 'why',
  };
  const OKURI_KAZU = ['jusho.n', 'jusho.throw', 'jusho.diff', 'jusho.town'];
  const ONCE = { 'jusho-prepare-start': 1 };
  const ATO = 'ato'; // 送りの 返し「後で また」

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

  // 送り（K1b v2・2026-12-25）。env＝{root, ls, now, rnd16()}
  //   定め＝C:/Users/zeroa/reports/daikome_shadow_k1b_tanmatsu_v2_2026-12-25.md
  //   ★宛先は 自分の 倉庫だけ★（関数 dk_jusho_kage_ireru＝supabase/apply-jusho-kage.sql）。外の 会社へ 出さない
  //   送る 物＝いつも 11個（要らない 数も null で）。★ログインの 札は 付けない★＝誰の 数かを 倉庫に 残さない
  //   send は いつも Promise・投げない。true＝200 で 中身が true（1回だけの 札は「もう 受かっている」も true）
  //   ★200 の false を 成功に しない★（倉庫が 断った 数が 黙って 消える）
  //   okuru＝send の 元（A2a N4）：true＝受かった／false＝倉庫が 断った（200 の false）／ATO＝後で（届かない・他の 番号・送って いる 間 など）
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
    // 向き先が 読めない → null（送らない）
    function saki() {
      const C = g.DKConfig;
      if (!C || typeof C.SB_URL !== 'string' || typeof C.ANON_KEY !== 'string') return null;
      const moto = C.SB_URL.replace(/\/+$/, '');
      if (!moto || !C.ANON_KEY) return null;
      return { url: moto + '/rest/v1/rpc/dk_jusho_kage_ireru', key: C.ANON_KEY };
    }
    // 返し＝{status, retry, ok}／届かない・10秒で 切った・中身が 読めない → null
    //   10秒の 見張りは 200 の 中身を 読み終わるまで 外さない。切った 後に 来た 返事と 投げは 飲む
    function post(s, body) {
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
          headers: {
            apikey: s.key,
            Authorization: 'Bearer ' + s.key,
            'Content-Type': 'application/json',
          },
          body: body,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
        };
        if (c) o.signal = c.signal;
        g.fetch(s.url, o)
          .then(function (r) {
            if (r.status !== 200) {
              owari({ status: r.status, retry: r.headers && r.headers.get('retry-after') });
              return null;
            }
            return r.json().then(function (v) {
              owari({ status: 200, v: v });
            });
          })
          .then(null, function () {
            owari(null);
          });
      });
    }
    // msg＋札。base＝{set, at, run}＋記録の 在る 公開は dev（無ければ dev(k)）
    async function okuru(msg, tags, base) {
      let key = null;
      try {
        if (g.navigator && g.navigator.webdriver === true) return ATO;
        const m = Object.prototype.hasOwnProperty.call(OKURI_MSG, msg) ? OKURI_MSG[msg] : null;
        if (!m) return ATO;
        if (!base || !base.set || !base.at || !base.run) return ATO;
        const k = base.set + '|' + base.at;
        const once = ONCE[msg] ? msg + '|' + k : null;
        if (once && (mem[once] || (lsGet(SENT_LS) || {})[once])) return true;
        const now = env.now();
        if (mate && now >= mate.at && now - mate.at < mate.ms) return ATO;
        const s = saki();
        if (!s) return ATO;
        const kazu = OKURI_KAZU.map(function (x) {
          return m === 'sum' ? tags && tags[x] : null;
        });
        if (m === 'sum' && !kazu.every(Number.isInteger)) return ATO; // 数の 箱が 壊れて いる
        const b = msg + '|' + k + '|' + ((tags && tags['jusho.why']) || '');
        if (busy[b]) return ATO;
        busy[b] = 1;
        key = b;
        const r = await post(
          s,
          JSON.stringify({
            p_set: base.set,
            p_at: base.at,
            p_run: base.run,
            p_dev: base.dev || dev(k),
            p_os: osOf(g.navigator),
            p_msg: m,
            p_why: (m === 'why' && tags && tags['jusho.why']) || '',
            p_n: kazu[0],
            p_throw: kazu[1],
            p_diff: kazu[2],
            p_town: kazu[3],
          })
        );
        if (r && r.status === 429) {
          const byou = Number(r.retry);
          mate = { at: env.now(), ms: byou > 0 && isFinite(byou) ? byou * 1000 : OKURI_MA };
        }
        if (!r || r.status !== 200 || typeof r.v !== 'boolean') return ATO;
        if (!r.v) return false;
        if (once) {
          mem[once] = 1;
          const sent = lsGet(SENT_LS) || {};
          sent[once] = env.now();
          lsSet(SENT_LS, sent);
        }
        return true;
      } catch (e) {
        return ATO;
      } finally {
        if (key) delete busy[key];
      }
    }
    async function send(msg, tags, base) {
      return (await okuru(msg, tags, base)) === true;
    }
    return { send: send, okuru: okuru, _dev: dev };
  }

  // env＝{fetch, caches, ls, now, setTimeout, clearTimeout, subtle, host, visible(), idle(), today(sp), run, os, send(msg,tags,base)＝sender の okuru, dev(k), rnd16()＝16桁の でたらめ, io}
  //   P2a（12-25・定め＝C:/Users/zeroa/reports/daikome_shadow_p2a1_tomaru_v6／p2a2_shirase_v6）裏は 自分で 止まる：
  //     見えて 比べて いる 間だけ 印 jusho-iki を 持つ。印が 残ったまま 開いた＝落ちた → その 公開（set|at）は この端末で もう しない。投げた 時も 同じ
  //     落ちた・投げた は 公開ごとの 記録の pend から 送る（A2b・2027-01-01・定め＝reports/daikome_kengai_A2b_v12_2027-01-01.md）
  //     裏は ios・android だけ・箱に 書けない 端末では しない。on の 道には 何も 足さない
  //   host＝<線の 倉庫>/storage/v1/object/public/jusho/ ・ idle()＝Business.jushoIdle()・today(sp)＝今の 道の 止まりの 字（無い＝null）
  function page(env) {
    const ps = {
      state: 'off',
      set: null,
      at: null,
      metaSha: null,
      readAt: -Infinity,
      reading: null,
      run: env.run || null,
      runTag: null,
      active: false,
      timer: null,
      stopped: true,
      kage: false, // 読んだ ban が shadow
      p: env.rnd16 ? env.rnd16() : '', // この頁の 名。印に 書いて 自分の 物かを 見る（覚えず 毎回 箱を 読む）
      mitsuketa: false, // 前の 頁の 印を もう 見た
      nokori: false, // 落ちた 事を 書けなかった＝この頁は 比べない・印は 次の 起動まで 残す
      satta: false, // pagehide の 後
      stop: null, // 止めた 公開（箱が 書けない 時も 効く）
      kirokuMem: null, // 箱に 書けなかった 記録（頁の 間 これを 使う）
      maeKesu: false, // 前の 形の 鍵を 引き継いだ（記録が 書けたら 消す）
      okuriAt: null, // 最後に start と 数を 送った 時（null＝次の 良い 読みで 送る）
      okuriNaka: false, // 送りが 走って いる
      okuriMata: false, // 走って いる 間に 頼まれた
      pendAt: {}, // pend を 最後に 試した 時
      startNaka: {}, // 送って いる start
      pair: null, // 最後に 良く 読めた 札と 一式 {ban, banS, setS, meta, t}（1つだけ）
      sute: false, // 新しい 公開を 見た＝今の pair は もう 戻る 先に しない
      mita: null, // この頁で 最後に 見た 札（これと 違う 箱の pair は 使わない）
      modoshita: false, // 箱の pair を もう 見た（または 消した）
      hakoNashi: false, // 箱の pair を 消し終えた
      kaitaAt: -Infinity, // 箱へ 書いた t
      kura: Promise.resolve(), // 箱の 書き・消しの 順
      yomi: 0, // 読みの 番号（切った 古い 読みを 効かせない）
      kiru: null, // 今の 網の 読みを 切る 口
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
        // 地図の 用意を 始めた＝この 公開の start が 要る。受かるまで 記録が 覚える
        const r = msg === 'jusho-prepare-start' ? sagasu(koukai()) : null;
        return r ? okuruStart(r) : env.send(msg, tags, whyBase(tags && tags['jusho.why']));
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
      motsu: shirushi,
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
    // ---------- 公開ごとの 記録（A2a N1・N2・N5）----------
    //   k＝set|at。run と dev は 作った 時の 物を ずっと 使う（1つの 公開＝1つの 版・1つの 端末番号）
    //   start＝none／need（地図の 用意を 始めた）／sent・sum.acked＝倉庫が 受けた n
    //   pend＝まだ 送って いない 落ちた・投げた・seen＝数えた 印の t（A2b）
    function kazuYoi(s) {
      return (
        !!s &&
        [s.n, s.throw, s.diff, s.town].every(function (v) {
          return Number.isInteger(v) && v >= 0 && v <= s.n;
        })
      );
    }
    function kazu0() {
      return { n: 0, throw: 0, diff: 0, town: 0, acked: 0 };
    }
    // 形が 違う → null。数だけ 壊れて いる → 数だけ 0 から
    function totonoeru(r) {
      if (!r || typeof r.k !== 'string' || !/^[0-9a-f]{16}\|./.test(r.k)) return null;
      if (!/^[0-9a-f]{64}$/.test(r.run) || !/^[0-9a-f]{16}$/.test(r.dev)) return null;
      const s = r.sum;
      const yoi = kazuYoi(s);
      const a = yoi && Number.isInteger(s.acked) && s.acked >= 0 && s.acked <= s.n ? s.acked : 0;
      return {
        k: r.k,
        run: r.run,
        dev: r.dev,
        start: r.start === 'need' || r.start === 'sent' ? r.start : 'none',
        pend: r.pend && typeof r.pend === 'object' ? r.pend : {},
        seen: r.seen === undefined ? null : r.seen,
        no: Number.isInteger(r.no) && r.no > 0 ? r.no : 0,
        sum: yoi ? { n: s.n, throw: s.throw, diff: s.diff, town: s.town, acked: a } : kazu0(),
      };
    }
    function kiroku() {
      if (ps.kirokuMem) return ps.kirokuMem;
      const v = lsGet(KIROKU_LS);
      return Array.isArray(v) ? v.map(totonoeru).filter(Boolean) : [];
    }
    // 書いて 読み戻す。書けない → 頁の 間 memory で 数える
    function nokosu(l) {
      const s = JSON.stringify(l);
      let ok = false;
      try {
        env.ls.setItem(KIROKU_LS, s);
        ok = env.ls.getItem(KIROKU_LS) === s;
        if (ok && ps.maeKesu) {
          env.ls.removeItem(CNT_LS);
          env.ls.removeItem(DAN_LS);
          ps.maeKesu = false;
        }
      } catch (e) {
        /* 下で memory へ */
      }
      ps.kirokuMem = ok ? null : l;
    }
    function sagasu(k, l) {
      return (
        (l || kiroku()).find(function (r) {
          return r.k === k;
        }) || null
      );
    }
    // 送りの 返事の 後：読み直して その 1件だけ 直す。消えた・作り直された → 何も 書かない
    function naosu(r0, f) {
      const l = kiroku();
      const r = sagasu(r0.k, l);
      if (!r || r.dev !== r0.dev) return;
      f(r, l);
      nokosu(l);
    }
    // l に 1件 足す（書くのは 呼んだ 所）。k か run の 形が 違う → null
    function tasu(l, k, run, sum) {
      if (!totonoeru({ k: k, run: run, dev: '0'.repeat(16) })) return null; // 端末番号を 作る 前に 見る
      const r = totonoeru({
        k: k,
        run: run,
        dev: env.dev(k),
        start: (lsGet(SENT_LS) || {})['jusho-prepare-start|' + k] ? 'sent' : 'none',
        sum: sum,
      });
      if (!r) return null;
      l.push(r);
      while (l.length > KIROKU_MAX) {
        const furui = l.filter(function (x) {
          return x.k !== k;
        });
        const nai = furui.find(function (x) {
          return !Object.keys(x.pend).length;
        });
        l.splice(l.indexOf(nai || furui[0]), 1);
      }
      return r;
    }
    // pair を 置いた 時（無ければ 作る）。前の 形の 数は 同じ 公開の 物だけ 移す（N5）
    function tsukuru() {
      try {
        const b = ps.pair.ban;
        const k = b.set + '|' + b.at;
        const l = kiroku();
        if (sagasu(k, l)) return;
        const c = lsGet(CNT_LS);
        const d = lsGet(DAN_LS);
        const v = lsGet(DEV_LS); // env.dev が 書き換える 前に 読む
        const onaji = !!v && v.k === k;
        const dashita = !!d && d.k === k && d.d > 0;
        const sum = kazu0();
        // 段を 送った 後で 端末番号が 替わって いる → 移すと 2台分に なる
        if (c && c.k === k && kazuYoi(c) && (onaji || !dashita))
          ['n', 'throw', 'diff', 'town'].forEach(function (x) {
            sum[x] = c[x];
          });
        // 一式の run と 同じ（setYomu が 比べた 後だけ ここへ 来る）
        if (!tasu(l, k, ps.runTag, sum)) return;
        ps.maeKesu = true;
        nokosu(l);
      } catch (e) {
        /* 数えられない だけ。住所は 止めない */
      }
    }
    function baseOf(r) {
      return { set: r.k.slice(0, 16), at: r.k.slice(17), run: r.run, dev: r.dev };
    }
    // why の 送り主：記録が 在れば その 端末番号。killed・throw は 4つ とも 記録の 物（N1）
    function whyBase(w) {
      const b = base();
      const r = b && sagasu(koukai());
      if (!r) return b;
      return PEND.indexOf(w) >= 0 ? baseOf(r) : Object.assign(b, { dev: r.dev });
    }
    // ---------- 記録の 送り（A2a N3・N4）----------
    function dasu(msg, tags, b) {
      try {
        return Promise.resolve(env.send(msg, tags, b)).catch(function () {
          return ATO;
        });
      } catch (e) {
        return Promise.resolve(ATO);
      }
    }
    function okuruStart(r) {
      if (r.start === 'sent') return Promise.resolve(true);
      if (r.start === 'none')
        naosu(r, function (x) {
          x.start = 'need';
        });
      if (ps.startNaka[r.k]) return ps.startNaka[r.k];
      const p = dasu('jusho-prepare-start', { 'jusho.set': r.k.slice(0, 16) }, baseOf(r)).then(
        function (v) {
          delete ps.startNaka[r.k];
          if (v === true)
            naosu(r, function (x) {
              x.start = 'sent';
            });
          return v;
        }
      );
      ps.startNaka[r.k] = p;
      return p;
    }
    // 今の 公開＝最後に 見た 札（無ければ 使って いる 札）。断られても 捨てない
    function imaK() {
      return ps.mita ? ps.mita.set + '|' + ps.mita.at : koukai();
    }
    // 1件。受からなければ そこで 次の 記録へ。zen＝start と 数も 送る
    async function okuru1(k, zen) {
      const uketa = function (r, v) {
        if (v === false && k !== imaK())
          naosu(r, function (x, l) {
            x.no++;
            if (x.no >= KOTOWARI) l.splice(l.indexOf(x), 1);
          });
        return v === true;
      };
      let r = sagasu(k);
      if (zen && r && r.start === 'need' && !uketa(r, await okuruStart(r))) return;
      for (const w of PEND) {
        r = sagasu(k);
        const now = env.now();
        if (!r || !r.pend[w] || tooSoon(now, ps.pendAt[k + '|' + w], OKURI_MA)) continue;
        ps.pendAt[k + '|' + w] = now;
        if (!uketa(r, await dasu('jusho-why', { 'jusho.why': w }, baseOf(r)))) return;
        whyFuda.sumi(w, k, now); // 1日 1通の 今日の 分は これで 済み
        naosu(r, function (x) {
          delete x.pend[w];
        });
      }
      r = sagasu(k);
      if (!zen || !r || r.sum.n <= r.sum.acked) return;
      const s = r.sum;
      const n = s.n; // 待つ 間に 増えても 受かったのは この 数
      const kazu = { 'jusho.n': n, 'jusho.throw': s.throw, 'jusho.diff': s.diff };
      kazu['jusho.town'] = s.town;
      if (uketa(r, await dasu('jusho-shadow-sum', kazu, baseOf(r))))
        naosu(r, function (x) {
          if (n <= x.sum.n && n > x.sum.acked) x.sum.acked = n;
        });
    }
    // 良い 読みの 度に 呼ぶ。待たない・投げない・1度に 1本（走って いれば 後で もう 1回）
    async function okuru() {
      ps.okuriMata = true;
      if (ps.okuriNaka) return;
      ps.okuriNaka = true;
      try {
        while (ps.okuriMata) {
          ps.okuriMata = false;
          const now = env.now();
          const a = ps.okuriAt;
          const zen = a === null || now < a || now - a >= OKURI_KAN;
          if (zen) ps.okuriAt = now;
          const ks = kiroku().map(function (r) {
            return r.k;
          });
          for (const k of ks) await okuru1(k, zen);
        }
      } catch (e) {
        /* 次の 読みで また */
      } finally {
        ps.okuriNaka = false;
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
    // 箱の 印（無い・公開の 形で ない → null）
    function shirushiYomu() {
      const m = lsGet(IKI_LS);
      return m && typeof m.k === 'string' && /^[0-9a-f]{16}\|./.test(m.k) ? m : null;
    }
    // この頁が 書いた 印か。前の 形（p が 無い）は 誰の 物でも ない
    function jibun(m) {
      return !!m && typeof m.p === 'string' && m.p !== '' && m.p === ps.p;
    }
    function kesuShirushi() {
      try {
        env.ls.removeItem(IKI_LS);
      } catch (e) {
        /* 残る → 次の 起動で 止まる 側 */
      }
    }
    // この頁の 印だけ 消す（前の 頁・他の 窓の 印は 残す）
    function hanasu() {
      if (jibun(shirushiYomu())) kesuShirushi();
    }
    // K2 前の 頁の 印が 残って いる＝落ちた。頁で 1回・見えて いる 時だけ・この頁が 印を 書く 前
    function mitsukeru() {
      if (ps.mitsuketa || !env.visible()) return;
      ps.mitsuketa = true;
      const m = shirushiYomu();
      if (!m) return;
      const l = kiroku();
      // 記録が 無い → 印から 作る。前の 形（run が 無い）は 作れない＝今まで 通り 1日 1通の 道
      const r = sagasu(m.k, l) || tasu(l, m.k, m.run, kazu0());
      if (r) {
        const t = m.run && Number.isFinite(m.t) ? m.t : 0;
        if (r.seen !== t) {
          r.pend.killed = true;
          r.seen = t;
        }
        nokosu(l); // 書けない → memory から 送る
      }
      const ima = koukai();
      const s = lsGet(STOP_LS);
      let ok = !!s && (s.k === m.k || (!!ima && s.k === ima));
      if (!ok) {
        ps.stop = { k: m.k, why: 'killed' };
        lsSet(STOP_LS, ps.stop);
        const y = lsGet(STOP_LS);
        ok = !!y && y.k === m.k;
      }
      if (ok && !ps.kirokuMem) kesuShirushi();
      else ps.nokori = true;
    }
    // K1 読んで 比べて よいか（印には 触らない）
    function kakeru() {
      const k = koukai();
      if (!k || tomari(k) || ps.nokori || ps.satta || !env.visible()) return false;
      // 箱に 書けない＝落ちた 事を 覚えられない → しない
      try {
        env.ls.setItem(TAMESHI_LS, '1');
        const ok = env.ls.getItem(TAMESHI_LS) === '1';
        env.ls.removeItem(TAMESHI_LS);
        return ok;
      } catch (e) {
        return false;
      }
    }
    // K1 今 比べて よい 時だけ 印を 持つ。返し＝今の 公開の 印が この頁の 物か
    function shirushi() {
      if (!env.visible()) {
        hanasu();
        return false;
      }
      mitsukeru();
      const k = koukai();
      const b = ps.pair && !ps.sute ? ps.pair.ban : null;
      const iru = !!ps.p && ps.kage && !ps.satta && !ps.nokori && !!b && b.set + '|' + b.at === k;
      if (!iru || tomari(k) || !fresh()) {
        hanasu();
        return false;
      }
      const m = shirushiYomu();
      if (m && !jibun(m)) return false; // 他の 窓の 印。止まりに しない・次の 読みで また 見る
      if (m && m.k === k) return true;
      lsSet(IKI_LS, { k: k, run: ps.runTag, t: env.now(), p: ps.p });
      const y = shirushiYomu();
      return jibun(y) && y.k === k;
    }
    // 投げた → この 公開を 止めて 記録に 残す（送るのは 次の 良い 読み）
    function tomeru(w) {
      const k = koukai();
      if (!k) return;
      ps.stop = { k: k, why: w };
      lsSet(STOP_LS, ps.stop);
      const l = kiroku();
      const r = sagasu(k, l);
      if (r) {
        r.pend[w] = true;
        nokosu(l);
      }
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
      const r = PEND.indexOf(w) >= 0 ? sagasu(k) : null;
      if (r && r.pend[w]) return; // 記録から 送る（okuru1）
      const b = whyBase(w);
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
    // ---- 最後の 良い 札（pair）：箱 'jusho-f' の meta/pair に 1つだけ ----
    function kagiru(p) {
      return new Promise(function (ok) {
        env.setTimeout(function () {
          ok(null);
        }, YOMI_KIRU);
        p.then(ok, function () {
          ok(null);
        });
      });
    }
    function hako(f) {
      ps.kura = ps.kura.then(function () {
        return kagiru(
          Promise.resolve().then(async function () {
            if (!env.caches) return;
            // 箱が 無ければ 作らない（消す・読む だけの 時）
            if (f.tsukuru || !env.caches.has || (await env.caches.has(CACHE)))
              await f.suru(await env.caches.open(CACHE));
          })
        );
      });
      return ps.kura;
    }
    function wasureru() {
      ps.pair = null;
      ps.sute = false;
      ps.modoshita = true;
      kesuHako();
    }
    function kesuHako() {
      if (ps.hakoNashi) return;
      ps.kaitaAt = -Infinity;
      hako({
        suru: function (c) {
          return c.delete(PAIR_KEY);
        },
      });
      ps.hakoNashi = true;
    }
    function kaku(muri) {
      const p = ps.pair;
      if (!muri && Math.abs(p.t - ps.kaitaAt) < PAIR_KAKU) return;
      ps.kaitaAt = p.t;
      ps.hakoNashi = false;
      const s = JSON.stringify({ ban: p.banS, set: p.setS, t: p.t });
      hako({
        tsukuru: true,
        suru: function (c) {
          return c.put(PAIR_KEY, new Response(s, { status: 200 }));
        },
      });
    }
    // ban の 字 → 良い 札だけ（off は {state:'off'}・形が 違う → null）
    function banYomu(x) {
      let b = null;
      try {
        b = JSON.parse(x);
      } catch (e) {
        return null;
      }
      if (!b || b.v !== 4) return null;
      if (b.state === 'off') return b;
      if (b.state !== 'shadow' && b.state !== 'on') return null;
      return typeof b.set === 'string' &&
        /^[0-9a-f]{16}$/.test(b.set) &&
        typeof b.at === 'string' &&
        /^[0-9a-f]{64}$/.test(b.metaSha || '')
        ? b
        : null;
    }
    // 一式の 字 → {meta}／{w: 訳}
    async function setYomu(bytes, ban) {
      let meta = null;
      try {
        if ((await sha256Hex(env.subtle, bytes)) !== ban.metaSha) throw new Error('sha');
        meta = JSON.parse(new TextDecoder().decode(bytes));
      } catch (e) {
        meta = null;
      }
      if (!meta || meta.v !== 3) return { w: 'pointer' };
      if (!ps.run || !sameRun6(meta.run, ps.run)) return { w: 'run' };
      return { meta: meta };
    }
    function pcUra(ban) {
      return ban.state === 'shadow' && env.os !== 'ios' && env.os !== 'android';
    }
    // 箱の pair を 1回だけ 戻す（網で 読めない 時だけ 呼ぶ）。中身が 合わない → 消す
    async function modosu(g) {
      if (ps.modoshita || ps.pair) return;
      let x = null;
      await hako({
        suru: async function (c) {
          const r = await c.match(PAIR_KEY);
          if (r) x = await r.text();
        },
      });
      if (g !== ps.yomi || ps.pair || ps.modoshita) return;
      ps.modoshita = true;
      if (x === null) return;
      let o = null;
      try {
        o = JSON.parse(x);
      } catch (e) {
        o = null;
      }
      const ban = o && typeof o.set === 'string' && Number.isFinite(o.t) ? banYomu(o.ban) : null;
      const m = ps.mita;
      if (!ban || ban.state === 'off' || pcUra(ban)) return wasureru();
      if (m && (m.set !== ban.set || m.at !== ban.at || m.metaSha !== ban.metaSha))
        return wasureru();
      const y = await setYomu(utf8(o.set), ban);
      if (g !== ps.yomi) {
        ps.modoshita = false;
        return;
      }
      if (!y.meta) return wasureru();
      ps.pair = { ban: ban, banS: o.ban, setS: o.set, meta: y.meta, t: o.t };
      ps.kaitaAt = o.t;
      tsukuru();
    }
    // A1 S3 寿命。裏 72時間／表 48時間。表は 切れる 前に 始めた 業務の 間だけ あと 24時間まで
    function fresh() {
      const p = ps.pair;
      if (!p) return false;
      const d = env.now() - p.t;
      if (d < -TOKEI_MODORI) return false;
      if (p.ban.state === 'shadow') return d < IKI_URA;
      if (d < IKI_OMOTE) return true;
      if (d >= IKI_OMOTE + IKI_NOBI) return false;
      const s = env.shift ? env.shift() : null;
      return !!s && s.active === true && Number.isFinite(s.start) && s.start - p.t < IKI_OMOTE;
    }
    function furui() {
      const d = env.now() - ps.readAt;
      return d >= BAN_EVERY || d < 0; // 時計が 戻った → 待たずに 読む
    }
    function tomariWhy() {
      const y = tomari(koukai());
      if (y) why(y.why === 'throw' ? 'throw' : 'killed');
    }
    // pair を 使う。隠れて いる 間は 地図に 触らない。裏で 印が 持てない → 今日の 住所のまま
    function tsukau(shiraseru) {
      const p = ps.pair;
      if (!p || !fresh()) {
        goOff(null);
        return;
      }
      const b = p.ban;
      if (b.set !== ps.set || b.at !== ps.at) {
        ps.set = b.set;
        ps.at = b.at;
        ps.metaSha = null;
      }
      setKage(b.state === 'shadow');
      if (ps.satta || !env.visible()) return;
      if (ps.kage && !shirushi()) {
        goOff(null);
        if (shiraseru) tomariWhy(); // 網で 読めた 時だけ（1日 1通）
        return;
      }
      if (ps.metaSha !== b.metaSha || (ps.state !== 'on' && ps.state !== 'shadow')) {
        if (!inner.setMeta(b.set, p.meta, b.at)) {
          goOff('pointer');
          wasureru();
          return;
        }
        ps.metaSha = b.metaSha;
      }
      ps.state = b.state;
    }
    // 10秒で 切る。切った 後に 返って きても 何も しない
    function getText(url, opt) {
      return new Promise(function (ok, ng) {
        let owari = false;
        let timer = null;
        const ctl = env.AbortController ? new env.AbortController() : null;
        const sumu = function (f, v) {
          if (owari) return;
          owari = true;
          if (ps.kiru === kiru) ps.kiru = null;
          if (timer !== null && env.clearTimeout) env.clearTimeout(timer);
          f(v);
        };
        const kiru = function () {
          if (owari) return;
          sumu(ng, new Error('kiru'));
          if (ctl) ctl.abort();
        };
        ps.kiru = kiru;
        timer = env.setTimeout(kiru, YOMI_KIRU);
        env
          .fetch(url, Object.assign({}, opt, ctl ? { signal: ctl.signal } : null))
          .then(function (r) {
            if (r.status !== 200) return { st: r.status };
            return r.arrayBuffer().then(function (b) {
              return { st: 200, bytes: new Uint8Array(b) };
            });
          })
          .then(
            function (v) {
              sumu(ok, v);
            },
            function (e) {
              sumu(ng, e);
            }
          );
      }).catch(function () {
        return { st: 0 };
      });
    }
    // つながらない・混んで いる＝保つ。他の 番号は 倉庫の 答え＝止める
    function tamotsuSt(st) {
      return st === 0 || st === 408 || st === 429 || st >= 500;
    }
    // A1 S2 の 表。g＝この 読みの 番号（切られたら 何も 書かない）
    async function readOnce(g) {
      const t = env.now();
      const r = await getText(env.host + 'ban.json?t=' + t, { cache: 'no-store' });
      if (g !== ps.yomi) return;
      if (tamotsuSt(r.st)) {
        if (ps.sute)
          wasureru(); // 新しい 公開を 見た 後＝古い 札へは 戻らない
        else await modosu(g);
        if (g === ps.yomi) tsukau();
        return;
      }
      const ban = r.st === 200 ? banYomu(new TextDecoder().decode(r.bytes)) : null;
      if (ban) okuru(); // 読めた 度に（off・版違い・休みでも）。返事は 待たない
      if (!ban || ban.state === 'off' || pcUra(ban)) {
        setKage(false);
        if (r.st !== 200) {
          ps.set = null;
          ps.at = null;
        }
        goOff(r.st === 200 && !ban ? 'pointer' : null);
        wasureru();
        return;
      }
      ps.mita = ban;
      let sumi = false; // 止まりを もう 知らせた
      const onaji = function () {
        const b = ps.pair && !ps.sute ? ps.pair.ban : null;
        return !!b && b.set === ban.set && b.at === ban.at && b.metaSha === ban.metaSha;
      };
      const banS = new TextDecoder().decode(r.bytes);
      const yokatta = function () {
        const kawari = ps.pair.ban.state !== ban.state;
        ps.pair.ban = ban;
        ps.pair.banS = banS;
        ps.pair.t = t;
        kaku(kawari);
        tsukau(!sumi);
      };
      const ura = ban.state === 'shadow';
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
      if (ps.pair && !onaji()) {
        ps.sute = true;
        kesuHako();
      }
      setKage(ura);
      if (ura && !ps.satta && env.visible() && !kakeru()) {
        goOff(null);
        // 落ちて 休む 間は 札だけ 残す（A1 S5）。印が 書けない 端末は 何も しない
        if (!tomari(koukai())) return;
        tomariWhy();
        sumi = true;
      }
      if (onaji()) return yokatta();
      const m = await getText(env.host + 'sets/' + ban.set + '.json');
      if (g !== ps.yomi) return;
      if (m.st !== 200) {
        if (tamotsuSt(m.st)) {
          await modosu(g); // 開き直した 後＝箱の 一式が 同じ 公開なら それで 足りる
          if (g !== ps.yomi) return;
          if (onaji()) return yokatta();
        }
        goOff(tamotsuSt(m.st) ? null : 'pointer');
        wasureru();
        return;
      }
      const y = await setYomu(m.bytes, ban);
      if (g !== ps.yomi) return;
      if (!y.meta) {
        goOff(y.w);
        wasureru();
        return;
      }
      ps.pair = {
        ban: ban,
        banS: banS,
        setS: new TextDecoder().decode(m.bytes),
        meta: y.meta,
        t: t,
      };
      tsukuru();
      ps.sute = false;
      ps.modoshita = true;
      kaku(true);
      tsukau(!sumi);
    }
    function read() {
      mitsukeru();
      if (ps.reading) return ps.reading;
      ps.readAt = env.now();
      const g = ++ps.yomi;
      const owari = function () {
        if (g === ps.yomi) ps.reading = null;
      };
      ps.reading = readOnce(g).then(owari, owari);
      return ps.reading;
    }
    function count(sp, a, threw) {
      try {
        const k = koukai();
        if (!sagasu(k)) tsukuru(); // 箱が 消された → 0 から
        const l = kiroku();
        const r = sagasu(k, l);
        if (!r) return;
        const c = r.sum;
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
        nokosu(l);
      } catch (e) {
        /* 数えが 落ちても 黙る */
      }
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
          if (koukai() !== k || ps.state !== 'shadow' || !shirushi()) return;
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
        if (ps.kage) shirushi(); // 取り直す だけ。持てなくても ban の 読み直しは 止めない
      } catch (e) {
        /* 黙る */
      }
      try {
        const id = env.idle();
        const rose = !!id.active && !ps.active;
        ps.active = !!id.active;
        // 隠れて いても 読む（地図と 数えは 見えて いる 間だけ・A1 S5）
        if (rose || furui()) read();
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
        if (ps.kage) shirushi(); // 仕事が 始まる 前に 同期で
        inner.start();
        if (ps.pair && !ps.sute) tsukau(); // 隠れて いる 間に 読めた 札を 使い始める
        if (furui()) read();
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
      if (ps.kage) shirushi();
    }
    // つながった：返らない 読みと 地図の 待ちを 捨てて すぐ 読む（A1 S6）
    function onOnline() {
      if (ps.stopped) return null;
      ps.okuriAt = null;
      ps.yomi++;
      if (ps.kiru) ps.kiru();
      ps.reading = null;
      inner.hidden();
      inner._st.fail = {};
      return read();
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
      onOnline: onOnline,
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
        // 業務の 始めと 続いて いるか（読む だけ）
        shift: function () {
          const b = B.getState();
          return { start: b.start_time, active: !!b.active };
        },
        today: function (sp) {
          const r = af && af.chimeiAt ? af.chimeiAt(sp.lat, sp.lng) : null;
          return r && typeof r.s === 'string' ? r.s : null;
        },
        os: osOf(g.navigator),
        send: snd.okuru,
        dev: snd._dev,
        rnd16: function () {
          return rnd16(g);
        },
      });
      pageOne = p;
      if (typeof g.addEventListener === 'function') {
        g.addEventListener('pagehide', p.onPagehide);
        g.addEventListener('pageshow', p.onPageshow);
        g.addEventListener('online', p.onOnline);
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
    IKI_URA: IKI_URA,
    IKI_OMOTE: IKI_OMOTE,
    IKI_NOBI: IKI_NOBI,
    BAN_EVERY: BAN_EVERY,
    OKURI_KAN: OKURI_KAN,
    _reset: function () {
      pageOne = null;
    },
    _one: function () {
      return pageOne;
    },
  };
});
