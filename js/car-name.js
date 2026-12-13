// ============================================================
// js/car-name.js
// ★画面に出す車の名前を1箇所で決める★ 2026-08-04
//
//   ★司さん「売上1の横の英語のやつ邪魔でしょうがない」★
//     給料明細に  売上1(7e1919ef-4aaa-411e-8db0-ba0424…)  と出ていた。
//     dk_device_labels が0件なので、端末ID(UUID)がそのまま画面に出ていた。
//
//   ★決まり★
//     1. 名前が付いていれば ★その名前★（司さんの呼び方＝4987 / 1466 / 1173）
//     2. 付いていなければ ★「車1」「車2」…★（短い仮名）
//     3. ★UUIDは画面に出さない★
//
//   仮名の番号は「端末IDの並び順」で決める。
//   ★同じ会社の中では毎回同じ番号になる★（画面を開くたびに車1と車2が入れ替わらない）。
//
//   ▼距離・料金・集計の数字には一切触らない。★見せ方だけ★。
// ============================================================
(function (global) {
  'use strict';

  // UUIDの形（8-4-4-4-12）。画面に出ていたら赤にするために使う。
  const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  function _str(v) {
    return typeof v === 'string' ? v : '';
  }
  function _arr(v) {
    return Array.isArray(v) ? v : [];
  }

  // dk_device_labels の行から「端末ID → 名前」を作る
  function labelMap(labels) {
    const m = {};
    _arr(labels).forEach(function (l) {
      if (!l) return;
      const id = _str(l.device_id);
      const name = _str(l.label || l.name).trim();
      if (id && name) m[id] = name;
    });
    return m;
  }

  // ★並び (2026-08-05・司さん「並べ変えや名前を決めれるようにしたら楽」)★
  //   dk_device_labels.sort_order。決めていない車は★後ろ★に回す。
  //   ★1つも決めていなければ今までどおり（端末IDの順）＝今の見え方は変わらない★
  function orderMap(labels) {
    const m = {};
    _arr(labels).forEach(function (l) {
      if (!l) return;
      const id = _str(l.device_id);
      const v = l.sort_order;
      const n = typeof v === 'number' ? v : parseFloat(v);
      if (id && isFinite(n)) m[id] = n;
    });
    return m;
  }

  // ★上下に動かして並べ替える (2026-08-09・司さん「ここで名前の変更と並べかえで
  //   上にある順から売上とかも一緒の並びになるように」)★
  //   ・動いたら ★全部に連番を振り直す★（虫食いを残さない＝次に動かした時にズレない）
  //   ・端は動かない（一番上で▲、一番下で▼は 何も起きない）
  //   ・返す rows を そのまま dk_device_labels に保存すれば、
  //     売上・給料・請求書 全部が この順になる（sortIds が同じ物を見ているため）
  function reorder(ids, index, dir) {
    const list = _arr(ids).map(_str).filter(Boolean);
    const i = typeof index === 'number' ? index : -1;
    const d = dir === 1 ? 1 : dir === -1 ? -1 : 0;
    const j = i + d;
    if (!d || i < 0 || i >= list.length || j < 0 || j >= list.length) {
      return { order: list, rows: [], changed: false };
    }
    const out = list.slice();
    const t = out[i];
    out[i] = out[j];
    out[j] = t;
    return {
      order: out,
      rows: out.map(function (id, k) {
        return { device_id: id, sort_order: k + 1 };
      }),
      changed: true,
    };
  }
  // ★n 番目へ 移して 全部を 1..N に 振り直す★ 2026-12-13 N5（司さん 12-06「2 を 3 に すると 3 が 2つ」）
  //   並びの 欄に 打った 時も、長押しで 引っ張った 時も ここ 1か所（定め 3）
  //   ・to が 端より 外なら 端へ（n<1 は 1・n>台数 は 最後）
  //   ・同じ 端末IDが 2回 来たら 1回目だけ（番号が 重ならない）
  //   ・changed＝並ぶ 順が 変わったか（番号の 重なりを 直す 要るかは 呼ぶ 側が 倉庫の 番号と 比べる）
  function moveTo(ids, fromIndex, toIndex) {
    const list = _arr(ids)
      .map(_str)
      .filter(Boolean)
      .filter(function (v, i, a) {
        return a.indexOf(v) === i;
      });
    const rowsOf = function (arr) {
      return arr.map(function (id, k) {
        return { device_id: id, sort_order: k + 1 };
      });
    };
    const i = typeof fromIndex === 'number' && Number.isFinite(fromIndex) ? fromIndex : -1;
    if (i < 0 || i >= list.length) return { order: list, rows: rowsOf(list), changed: false };
    let j = typeof toIndex === 'number' && Number.isFinite(toIndex) ? Math.floor(toIndex) : i;
    if (j < 0) j = 0;
    if (j > list.length - 1) j = list.length - 1;
    const out = list.slice();
    const t = out.splice(i, 1)[0];
    out.splice(j, 0, t);
    return { order: out, rows: rowsOf(out), changed: i !== j };
  }
  // 並べる（決めた順 → 決めていない物は 名前の順（数字は 数の 順）→ 名前も 無い 物は 端末IDの順で後ろ）
  //   2026-10-14 対立役：決めていない 車は ここ（端末IDの順）と 明細（payroll-daily carsOf＝名前の順）で
  //   並びが 食い違った ⇒ 名前の順に 揃え、明細も ここを 呼ぶ（1か所）
  function sortIds(ids, labels) {
    const ord = orderMap(labels);
    const named = labelMap(labels);
    return _arr(ids)
      .map(_str)
      .filter(Boolean)
      .filter(function (v, i, a) {
        return a.indexOf(v) === i;
      })
      .sort(function (a, b) {
        const oa = ord[a] === undefined ? Infinity : ord[a];
        const ob = ord[b] === undefined ? Infinity : ord[b];
        if (oa !== ob) return oa - ob;
        const na = named[a] || '';
        const nb = named[b] || '';
        // 比べて 0（'01' と '1'・全角と 半角・ア と ｱ 等）なら 端末IDの順へ 落とす（渡した 順で 変わらない 様に）
        const c = na && nb ? na.localeCompare(nb, 'ja', { numeric: true }) : 0;
        if (c) return c;
        if (na && !nb) return -1; // 名前の 在る 車が 先
        if (!na && nb) return 1;
        return a < b ? -1 : a > b ? 1 : 0; // ★同じなら端末IDの順＝毎回同じ★
      });
  }

  // ★画面に出す名前を作る★
  //   deviceIds … その会社の端末ID全部（仮名の番号を決めるのに要る）
  //   labels    … dk_device_labels の行
  //   返り値: 端末ID → 出す名前
  function nameMap(deviceIds, labels) {
    const named = labelMap(labels);
    // ★並べてから番号を振る＝毎回同じ番号になる★
    //   並びを決めていれば その順。決めていなければ端末IDの順（今までどおり）。
    const ids = sortIds(deviceIds, labels);

    const out = {};
    let n = 0;
    ids.forEach(function (id) {
      if (named[id]) {
        out[id] = named[id];
      } else {
        n += 1;
        out[id] = '車' + n; // ★UUIDは出さない★
      }
    });
    return out;
  }

  // 1件だけ欲しい時
  function nameOf(deviceId, deviceIds, labels) {
    const m = nameMap(deviceIds, labels);
    const id = _str(deviceId);
    return m[id] || '車';
  }

  // ★消した 車を 出すか★ 2026-12-04 K3+K5（司さん「消した物は その月の 終わりまで 月の 画面に 出す・前の データは 消さない」）
  //   ★決まりは ここ 1か所★（給料の 明細の 列・入力・自分の 車の 選び・車タブ が 呼ぶ）
  //   出す ＝ 印が 無い ／ 見る 範囲の 初日 ≤ 消した 日の 暦の 月の 末日 ／ その 範囲に 記録が 在る（hasRecord）
  //   例：12/10 に 消した 車 → 11/21〜12/20・12/21〜1/20 の 期に 出て 1/21〜 の 期から 出ない
  //   ★並べる 時に 絞るだけ★＝番号（nameMap）は 絞る 前の 全部で 振る・お金は 変えない
  function kesuMap(rows) {
    const m = {};
    _arr(rows).forEach(function (r) {
      if (!r) return;
      const id = _str(r.device_id);
      const d = _str(r.deleted_on).slice(0, 10);
      if (id && /^\d{4}-\d{2}-\d{2}$/.test(d)) m[id] = d;
    });
    return m;
  }
  function tsukiMatsu(ymd) {
    const y = parseInt(ymd.slice(0, 4), 10);
    const mo = parseInt(ymd.slice(5, 7), 10);
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return ymd.slice(0, 8) + (last < 10 ? '0' : '') + last;
  }
  function ikiteru(deviceId, kmap, shonichi, hasRecord) {
    const d = kmap && kmap[_str(deviceId)];
    if (!d) return true;
    if (hasRecord) return true;
    const s = _str(shonichi).slice(0, 10);
    if (!s) return true; // 範囲が 分からない 時は 出す（列が 多く 出るだけ）
    return s <= tsukiMatsu(d);
  }

  // ★［消す］［戻す］の 返りを 字に する★ 2026-12-04 K3+K5 定め11（車タブ・会社タブ の 1か所）
  //   ★HTTP の 成功だけで 成功に しない★＝返りの ok===true の 時だけ 一覧を 変える。生の 英語は 出さない
  const KESU_JI = {
    not_owner: 'この会社の持ち主でないため、できませんでした',
    dk_company_off: 'この会社は今止まっています。戻せません（管理者に連絡してください）',
    no_user: 'ログインが切れました。ログインし直してください（何も変わっていません）',
  };
  const KESU_DAME = 'うまくいきませんでした。もう一度押してください';
  function kesuKekka(kind, status, j) {
    const st = typeof status === 'number' ? status : 0;
    if (st >= 200 && st < 300 && j && j.ok === true) {
      if (kind === 'modosu')
        return { ok: true, ji: '戻しました。スマホでQRを読み直すと、また送れます' };
      const kesu = Number(j.kesu) || 0;
      const seki = Number(j.seki) || 0;
      return {
        ok: true,
        ji: kesu === 0 && seki === 0 ? 'もう消してあります' : '消しました（記録は消えません）',
        kesu: kesu,
        seki: seki,
      };
    }
    if (st === 401) return { ok: false, ji: KESU_JI.no_user };
    if (st >= 200 && st < 300 && j && j.ok === false && KESU_JI[j.reason])
      return { ok: false, ji: KESU_JI[j.reason] };
    return { ok: false, ji: KESU_DAME };
  }
  //   post(path, body) … fetch の 様に Response（の Promise）を 返す 関数（画面ごとの 呼び口）
  function kesuYobu(post, kind, companyId, deviceId) {
    const fn = kind === 'modosu' ? 'dk_kuruma_modosu' : 'dk_kuruma_kesu';
    const dame = function () {
      return kesuKekka(kind, 0, null);
    };
    let p;
    try {
      p = post('rpc/' + fn, JSON.stringify({ p_company_id: companyId, p_device_id: deviceId }));
    } catch (_) {
      return Promise.resolve(dame());
    }
    return Promise.resolve(p).then(function (r) {
      const st = (r && r.status) || 0;
      if (!r || typeof r.text !== 'function') return kesuKekka(kind, st, null);
      return r.text().then(function (t) {
        let j = null;
        try {
          j = JSON.parse(t);
        } catch (_) {
          j = null;
        }
        return kesuKekka(kind, st, j);
      }, dame);
    }, dame);
  }

  // ★画面に出す文字にUUIDが混ざっていないか★（テストと自己点検で使う）
  function hasUuid(text) {
    return UUID_RE.test(String(text == null ? '' : text));
  }

  const api = {
    UUID_RE: UUID_RE,
    labelMap: labelMap,
    orderMap: orderMap,
    sortIds: sortIds,
    reorder,
    moveTo: moveTo,
    nameMap: nameMap,
    nameOf: nameOf,
    hasUuid: hasUuid,
    kesuMap: kesuMap,
    tsukiMatsu: tsukiMatsu,
    ikiteru: ikiteru,
    kesuKekka: kesuKekka,
    kesuYobu: kesuYobu,
  };

  if (global) global.CarName = api;
  /* eslint-disable no-undef */
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);
