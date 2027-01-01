// ============================================================
// js/kane-hi.js
// ★お金の 日ごと（請求書・電子決済・売上表の 日）★ 2026-12-20 U2a（紙 reports/daikome_uriage_a4_u2a_v3.1）
//   shukei.html の 関数を 本体 そのままで 切り出した（★数は 1円も 変えていない★）。
//   ★2027-01-02 M1 だけ 数を 変えた★＝同じ 車・同じ 日に メーターの 勤務が 在る 手入力の 電子決済・請求書は 足さない（paysTsukuru）
//   ★2027-01-02 M1c-b★＝手の 額と メーターは 後で 直した 方を 使う（判じは teJunHantei の 1か所）
//   元の グローバルは o.* で 受ける。物差し＝tests/unit/_kane-hi-mae.js（6994d6bad の 元の 本体）と 同じ 数を 出す。
//   ・meterHiTsukuru / denshiKurumaHi / denshiPaysTsukuru … 元の まま
//   ・uriageHi(o) … 元の kamiUriageHi（売上表の 日の 箱）
//   ・paysTsukuru(o) … 元の recalc の 中の 請求書・電子決済の 塊（PAYS を 作るのは ここ だけ・shukei は 受けて 入れる だけ）
//   ★入る 物が 足りない・形が 違う ⇒ throw★（0円に 倒さない・shukei の recalc が 止めの 字を 出す）
// ============================================================
(function (global) {
  'use strict';

  // ★★メーターの 電子決済（日ごと）★★ 2026-12-15 B
  //   業務の 行の denshi_meter_yen（端末が 業務の 売上と 同じ 1回で 書く＝組が 揃う）
  //   null／無い＝この件より 前の 業務・古い 端末（メーターに 電子決済の 釦が 無い）＝0円。除いた 業務は 数えない。
  //   数で ない・負・整数で ない・その 業務の 売上を 越える ⇒ dame（0円に 倒さない＝その 年を 止める）
  //   ★DENSHI1：打った 車日（utta(s, d) が true）の 回は 飛ばす＝打った 額が メーター分を 置き換える（読めなくても 止めない）★
  function meterHiTsukuru(shifts, dateOf, ireru, utta) {
    const hi = {};
    let dame = '';
    (shifts || []).forEach(function (s) {
      if (!s || s.excluded === true) return;
      const v = s.denshi_meter_yen;
      if (v === null || v === undefined) return;
      const d = dateOf(s.started_at);
      if (!d || !ireru(d)) return;
      if (utta && utta(s, d)) return;
      const fare =
        s.fare_total_yen === null || s.fare_total_yen === undefined ? 0 : s.fare_total_yen;
      if (
        typeof v !== 'number' ||
        !isFinite(v) ||
        v < 0 ||
        Math.floor(v) !== v ||
        typeof fare !== 'number' ||
        !(v <= fare)
      ) {
        if (!dame)
          dame =
            'メーターの電子決済を読めません（' +
            Number(d.slice(5, 7)) +
            '月' +
            Number(d.slice(8, 10)) +
            '日）';
        return;
      }
      if (v) hi[d] = (hi[d] || 0) + v;
    });
    return { hi: hi, dame: dame };
  }
  // 止めの 字の「◯月◯日 車名」
  function hiSha(d, dev, na) {
    return Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日 ' + na(dev);
  }
  // ★★電子決済の 打った 額（車×日）★★ 2026-12-19 DENSHI1（司さん 12-18「請求書と同じにしろ」・紙 reports/daikome_denshi1c_v6.md）
  //   空＝メーター／打てば その 車日の メーター分を 置き換える／0＝なし。車日の どれかの 回に 打てば 打った 額の 和（空の 回は 0）。
  //   o＝{ shifts, edits, sen（'aru'|'nai'|'yomenai'）, ochi（[{shift_id}]｜読めない）, dateOf, ireru, na(dev) }
  //   返り＝{ uchi:{日:円}, utta:{日:{車:true}}, sha:{日:{車:{uchi, meter}}}, kieta:[{hi, dev, n}], dame }
  //   ★止める（dame）★＝線を 読めない・在る 線で 鍵が 無い・打った 値が 読めない・空に 戻せなかった 印（ochi）と 打った 額が 同じ 車日
  function denshiKurumaHi(o) {
    const out = { uchi: {}, utta: {}, sha: {}, kieta: [], dame: '' };
    if (o.sen === 'nai') return out; // ★列が 無い 倉庫＝今の 数（打った 額は 全部 空と 同じ）★
    const YOMENAI = '電子決済の額を読めません。もう一度読んでください';
    if (o.sen !== 'aru' || !Array.isArray(o.ochi)) {
      out.dame = YOMENAI;
      return out;
    }
    const hiNa = function (d, dev) {
      return hiSha(d, dev, o.na);
    };
    const edBy = {};
    let kagiNai = false;
    (o.edits || []).forEach(function (e) {
      if (!e || !e.shift_id) return;
      if (!('denshi_uchi_yen' in e) || !('denshi_uchi_kieta' in e)) kagiNai = true;
      edBy[e.shift_id] = e;
    });
    if (kagiNai) {
      out.dame = YOMENAI;
      return out;
    }
    const kietaBy = {};
    let dameHi = '';
    (o.shifts || []).forEach(function (s) {
      if (!s || !s.shift_id) return;
      const d = o.dateOf(s.started_at);
      if (!d || !o.ireru(d)) return;
      const dev = s.device_id;
      const e = edBy[s.shift_id];
      // ★空に 戻した 知らせ★（除いた 回も）
      if (e && e.denshi_uchi_kieta !== null && e.denshi_uchi_kieta !== undefined) {
        const kk = d + '|' + dev;
        if (!kietaBy[kk]) {
          kietaBy[kk] = { hi: d, dev: dev, n: 0 };
          out.kieta.push(kietaBy[kk]);
        }
        kietaBy[kk].n += Number(e.denshi_uchi_kieta) || 0;
      }
      if (s.excluded === true) return;
      const c = ((out.sha[d] = out.sha[d] || {})[dev] = out.sha[d][dev] || {
        uchi: 0,
        meter: 0,
        utta: false,
      });
      const m = s.denshi_meter_yen;
      if (typeof m === 'number' && isFinite(m)) c.meter += m;
      const v = e ? e.denshi_uchi_yen : null;
      if (v === null || v === undefined) return;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
        if (!dameHi) dameHi = '電子決済の額を読めません（' + hiNa(d, dev) + '）';
        return;
      }
      c.utta = true;
      c.uchi += v;
      (out.utta[d] = out.utta[d] || {})[dev] = true;
      out.uchi[d] = (out.uchi[d] || 0) + v;
    });
    if (dameHi) {
      out.dame = dameHi;
      return out;
    }
    // ★空に 戻せなかった（ochi）＋打った 額＝止める★（除いた 回の 印も）
    const shBy = {};
    (o.shifts || []).forEach(function (s) {
      if (s && s.shift_id) shBy[s.shift_id] = s;
    });
    o.ochi.some(function (r) {
      const s = r && shBy[r.shift_id];
      if (!s) return false;
      const d = o.dateOf(s.started_at);
      if (!d || !o.ireru(d) || !(out.utta[d] && out.utta[d][s.device_id])) return false;
      out.dame =
        'メーターの電子決済が変わりました（' +
        hiNa(d, s.device_id) +
        '）。「入力」で電子決済を入れ直してください';
      return true;
    });
    return out;
  }
  // ★電子決済の 行（PAYS に 足す 分）★ 2026-12-15 B
  //   手入力＝今の 優先（車＞日＞月）の まま／メーター分＝いつも 足す（優先に 巻き込まない・印 meter）
  //   o＝{ kuruma, shirushi（額の 無い 印だけの 日・無くて よい）, hiDe, pp, meter, tsukiNoHi, tsukiKagi, kikanStart, year }
  function denshiPaysTsukuru(o) {
    const pays = [];
    const higotoNoTsuki = {};
    // ★車ごとが 1件でも 在る 月は ★車ごとだけ★ を 使う（二重に 数えない）
    const kurumaNoTsuki = {};
    Object.keys(o.kuruma).forEach(function (d) {
      if (!o.tsukiNoHi(d) || !o.kuruma[d]) return;
      kurumaNoTsuki[o.tsukiKagi(d)] = true; // ★二重 防ぎも 会社の 期間の 月で★
      higotoNoTsuki[o.tsukiKagi(d)] = true;
      pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.kuruma[d] });
    });
    // ★印だけの 日★ 2027-01-02 M1（手入力の 額は メーターが 在る ので 足さない・日と 月の まとめは 起こさない）
    Object.keys(o.shirushi || {}).forEach(function (d) {
      if (!o.tsukiNoHi(d)) return;
      kurumaNoTsuki[o.tsukiKagi(d)] = true;
      higotoNoTsuki[o.tsukiKagi(d)] = true;
    });
    Object.keys(o.hiDe).forEach(function (d) {
      if (!o.tsukiNoHi(d) || !o.hiDe[d]) return;
      // ★車ごとが 在る 月は 日ごとを 足さない★
      if (kurumaNoTsuki[o.tsukiKagi(d)]) return;
      higotoNoTsuki[o.tsukiKagi(d)] = true;
      pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.hiDe[d] });
    });
    // 月ごとの 電子決済 手入力を「その月の 期間の 頭の 日ぶん」として足す（末日の 会社＝1日・今まで 通り）
    //   鍵 'YYYY-MM'＝期間の 名前の 月（2026-10-24 会社の 締め日・叩き役 K-5）
    Object.keys(o.pp).forEach(function (k) {
      const ky = Number(k.slice(0, 4));
      const km = Number(k.slice(5, 7));
      if (ky !== o.year || !(km >= 1 && km <= 12) || !o.pp[k]) return;
      if (higotoNoTsuki[k]) return; // ★日ごとが 在る 月は 足さない★
      pays.push({ pay_date: o.kikanStart(km), invoice_yen: 0, denshi_yen: o.pp[k] });
    });
    // ★メーター分★（手入力の 優先の 後・higotoNoTsuki を 立てない）
    Object.keys(o.meter).forEach(function (d) {
      if (!o.tsukiNoHi(d) || !o.meter[d]) return;
      pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.meter[d], meter: true });
    });
    // ★DENSHI1 打った 額★＝その 車日の メーター分の 置き換え＝メーター分と 同じ 道（higotoNoTsuki を 立てない）・表は「手」の 列
    Object.keys(o.uchi || {}).forEach(function (d) {
      if (!o.tsukiNoHi(d) || !o.uchi[d]) return;
      pays.push({ pay_date: d, invoice_yen: 0, denshi_yen: o.uchi[d] });
    });
    return pays;
  }

  // ★★売上表（月ごと）の「日ごと」★★ 2026-09-25（元 shukei.html kamiUriageHi）
  //   数え方は 月の 合計と 同じ（GetsujiAgg）＝売上＝Σ(メーター − 実費)／未収＝請求書＋電子決済／
  //   現金＝メーター − 請求書 − 電子決済 − その場で現金の経費（＝メーター − 未収 − 現金で 払った 経費・2026-12-22 GENKIN-KEIHI B）
  //   日の 箱は「期間の 何番目の 日」（会社の 締めの 期間＝紙の k.hibi と 同じ 並び）
  //   o＝{ pays（PAYS）, kikanDates（kikanOf(tsuki).dates）, byDate（CTX && CTX.byDate） }
  //   pays・kikanDates が 配列で ない ⇒ throw（空に 倒すと 請求書・電子決済が 0円の 紙が 出る）
  function uriageHi(o) {
    if (!o || !Array.isArray(o.pays)) throw new Error('KaneHi.uriageHi: pays が 配列で ありません');
    if (!Array.isArray(o.kikanDates))
      throw new Error('KaneHi.uriageHi: kikanDates が 配列で ありません');
    // ★経費の 種類の 払い方が 読めたか★ 2026-12-22 GENKIN-KEIHI B（CTX.genkinDame）
    //   boolean で ない＝渡し忘れ ⇒ throw（pays・kikanDates と 同じ）・true＝読めない ⇒ throw（今の 失敗の 道）
    if (typeof o.genkinDame !== 'boolean')
      throw new Error('KaneHi.uriageHi: genkinDame が ありません');
    if (o.genkinDame) throw new Error('KaneHi.uriageHi: 経費の 種類の 記録が 読めません');
    const hi = {};
    const gk = {}; // 日の 箱 → その場で 現金の 経費
    const ban = {};
    o.kikanDates.forEach(function (d0, i) {
      ban[d0] = i + 1;
    });
    function masu(d) {
      if (!hi[d]) hi[d] = { uriage: 0, keihi: 0, seikyu: 0, denshi: 0, genkin: 0 };
      return hi[d];
    }
    const by = o.byDate || {};
    Object.keys(by).forEach(function (date) {
      const d = ban[date];
      if (!d) return;
      const cars = by[date] || {};
      const x = masu(d);
      Object.keys(cars).forEach(function (dev) {
        const c = cars[dev];
        if (!c) return;
        x.uriage += (Number(c.sales) || 0) - (Number(c.expense) || 0);
        x.keihi += Number(c.expense) || 0;
        gk[d] = (gk[d] || 0) + (Number(c.genkinKeihi) || 0);
      });
    });
    o.pays.forEach(function (p2) {
      if (!p2) return;
      const d = ban[String(p2.pay_date || '').slice(0, 10)];
      if (!d) return;
      const x = masu(d);
      x.seikyu += Number(p2.invoice_yen) || 0;
      x.denshi += Number(p2.denshi_yen) || 0;
    });
    Object.keys(hi).forEach(function (d) {
      // 現金＝メーター（売上＋経費）− 請求書 − 電子決済 − その場で 現金の 経費（後払いは 引かない）
      hi[d].genkin = hi[d].uriage + hi[d].keihi - hi[d].seikyu - hi[d].denshi - (gk[d] || 0);
    });
    return hi;
  }

  // ★★打った 請求書より 後に メーターが 変わって いたら メーターを 使う★★ 2027-01-02 M2b1（司さん「最後に直した物が正」）
  //   紙 reports/daikome_kotoba_2027-01-01/sadame_m2b1_v2.md。倉庫は 書き換えず 読む 時に 比べる。判じは ここ 1か所
  //   控え（dk_shift_edits.seikyu_mita）＝打った 時に 見ていた メーター「合計@saigo@打った額@送った時刻」（時刻は ミリ秒・saigo は 無ければ 空・4つ目は 見ない）
  //   メーター＝車×日：数える 回の 窓 goukei の 和と 一番 新しい saigo（行が 無ければ 0 と 空）
  //   車日に 古い 控えが 1つでも 在れば 合う 控えの 行だけ 残し、他（古い・控えなし）は 写しで 空に する（全部 空＝メーターの 額）
  //   o＝{ shifts, edits, gyoumuSeikyu, sen, kara, made（合計を 読んだ 範囲・made 未満）, dateOf, ireru（知らせる 日）, seikyuUtta }
  //   返り＝{ edits（写し・生の 行は 触らない）, tsukawanai: [{ hi, dev, n }], dame }
  function seikyuHikaeYomu(v) {
    const m = /^(-?\d{1,15})@(\d{0,15})@(\d{1,15})@[^@]*$/.exec(typeof v === 'string' ? v : '');
    return m && { goukei: Number(m[1]), saigo: m[2] && Number(m[2]), utta: Number(m[3]) };
  }
  // 窓の saigo（字）→ ミリ秒。null＝空・無い 鍵／時刻で ない＝NaN（小数は 3桁に 揃える＝読む 機械で 変わらない）
  function saigoMs(v) {
    if (v === null) return '';
    if (typeof v !== 'string') return NaN;
    return Date.parse(v.replace(/\.(\d+)/, (m, x) => '.' + (x + '00').slice(0, 3)));
  }
  function seikyuMitaHantei(o) {
    const out = { edits: o.edits || [], tsukawanai: [], dame: '' };
    // 日|車 → メーター（seikyuMitaTsukuru が 使う・数えない 鍵＝返りの 形は 変えない）
    Object.defineProperty(out, 'meter', { value: {} });
    if (o.sen === 'nai') return out; // ★列が 無い 倉庫＝今の 数★
    const YOMENAI = '請求書の額を読めません';
    if (o.sen !== 'aru') {
      out.dame = YOMENAI;
      return out;
    }
    const edBy = {};
    out.edits.forEach(function (e) {
      if (e && e.shift_id) edBy[e.shift_id] = e;
    });
    const sha = {}; // 日|車 → メーターと 打った 行
    const kai = {}; // 回 → その 車日
    (o.shifts || []).forEach(function (x) {
      if (!x || !x.shift_id || x.excluded === true) return;
      const d = o.dateOf(x.started_at);
      if (!d || d < o.kara || d >= o.made) return; // 合計を 読んで いない 日は 判じない
      const k = d + '|' + x.device_id;
      const c = (sha[k] = sha[k] || { hi: d, dev: x.device_id, goukei: 0, saigo: '', gyou: [] });
      kai[x.shift_id] = c;
      const e = edBy[x.shift_id];
      if (!o.seikyuUtta(e)) return;
      const h = seikyuHikaeYomu(e.seikyu_mita);
      c.gyou.push({ e: e, hikae: h && h.utta === e.seikyu_yen ? h : null });
    });
    (o.gyoumuSeikyu || []).forEach(function (g) {
      const c = g && kai[g.shift_id];
      if (!c || c.hi !== String(g.date).slice(0, 10)) return;
      c.goukei += Number(g.goukei) || 0;
      const t = saigoMs(g.saigo);
      if (Number.isNaN(t)) c.yomenai = true;
      else if (t !== '' && (c.saigo === '' || t > c.saigo)) c.saigo = t;
    });
    Object.keys(sha).forEach(function (k) {
      out.meter[k] = sha[k];
    });
    const kara = {}; // 使わない 回
    Object.keys(sha).forEach(function (k) {
      const c = sha[k];
      const au = function (r) {
        return !!r.hikae && r.hikae.goukei === c.goukei && r.hikae.saigo === c.saigo;
      };
      const hikaeAri = c.gyou.filter(function (r) {
        return r.hikae;
      });
      if (!hikaeAri.length) return;
      if (c.yomenai) {
        out.dame = YOMENAI; // 時刻が 読めない＝古いか 決められない
        return;
      }
      if (hikaeAri.every(au)) return;
      let n = 0;
      c.gyou.forEach(function (r) {
        if (au(r)) return;
        kara[r.e.shift_id] = true;
        n += r.e.seikyu_yen;
      });
      if (o.ireru(c.hi)) out.tsukawanai.push({ hi: c.hi, dev: c.dev, n: n });
    });
    out.edits = out.edits.map(function (e) {
      return e && kara[e.shift_id] ? Object.assign({}, e, { seikyu_yen: null }) : e;
    });
    return out;
  }

  // ★★倉庫の 関数 dk_seikyu_uchi に 渡す「見た 物」を 作る★★ 2027-01-02 M2b2c（紙 sadame_m2b2c_gamen_v2.md 決め2）
  //   o＝{ zen（その 車日の 全部の 回・外した 回も）, edits（shift_id → 生の 行）, gyoumuSeikyu（窓の 生の 行）, hi, dateOf, seikyuUtta }
  //   返り＝{ gyou, goukei, saigo（ミリ秒・無ければ null）, akeru（判じで 使われて いない 回） }／読めない＝null（送らない）
  //   行の 無い 回・打って いない 回＝yen・mita とも null
  function seikyuMitaTsukuru(o) {
    const zen = o.zen || [];
    if (!zen.length) return null;
    const edits = zen
      .map(function (s) {
        return o.edits[s.shift_id];
      })
      .filter(Boolean);
    const h = seikyuMitaHantei({
      shifts: zen,
      edits: edits,
      gyoumuSeikyu: o.gyoumuSeikyu,
      sen: 'aru',
      kara: o.hi,
      made: o.hi + '~', // その 日だけ（字の 比べで 日の 直ぐ 後ろ）
      dateOf: o.dateOf,
      ireru: function () {
        return true;
      },
      seikyuUtta: o.seikyuUtta,
    });
    const m = h.meter[o.hi + '|' + zen[0].device_id] || { goukei: 0, saigo: '' };
    if (h.dame || m.yomenai) return null;
    const nai = function (v) {
      return v === undefined ? null : v;
    };
    return {
      gyou: zen.map(function (s) {
        const e = o.edits[s.shift_id] || {};
        return {
          id: s.shift_id,
          hazu: s.excluded === true,
          yen: nai(e.seikyu_yen),
          mita: nai(e.seikyu_mita),
        };
      }),
      goukei: m.goukei,
      saigo: m.saigo === '' ? null : m.saigo,
      akeru: edits
        .filter(function (e, i) {
          return h.edits[i] !== e;
        })
        .map(function (e) {
          return e.shift_id;
        }),
    };
  }

  // ★★手入力の 額と メーター＝後で 直した 方を 使う★★ 2027-01-02 M1c-b（司さん「最後に修正した物が正・足さない」）
  //   紙 reports/daikome_kotoba_2027-01-01/sadame_m1c_b_v51.md。車×日×項目ごとに 上から 最初に 当たった 1行・判じは ここ 1か所
  //   1 数える 勤務が 無い／2 回の 欄に 打って ある／3 手の 額が 0／4 古い denshi_yen が 在る（電子だけ）／5 make ⇒ 今の 計算の まま
  //   6 事が ochi・無い・列を 読めない／7 gaku で 後の 額が 無い ⇒ 分からない（dame）
  //   8 gaku ⇒ 手の 額＋手の 後の 乗車の 額（その 車日の メーター分を 置き換える）
  //   列＝倉庫の 窓 dk_manual_days の *_jun・*_ato（supabase/apply-te-jun.sql）
  //   o＝{ shifts, edits（seikyuMitaHantei の 後の 写し）, manualDays, denshiUtta（denshiKurumaHi の utta）, num, dateOf,
  //        ireru, kinmuHi, seikyuUtta, na(dev) }
  //   返り＝{ denshi:{日:{車:円}}, seikyu:{日:{車:円}}（8 の 車日だけ）, okikae(s, d)＝電子の メーター分を 数えない 車日, dame }
  //   順は teJunBan・8 の 額は teTsukau の 1か所（入力の 画面の teShaHi も 同じ 物を 使う）
  function teJunBan(x) {
    if (!x.kinmu) return 1;
    if (x.utta) return 2;
    if (!x.yen) return 3;
    if (x.furui) return 4;
    if (x.jun === 'make') return 5;
    if (x.jun !== 'gaku') return 6;
    return Number.isInteger(x.ato) ? 8 : 7;
  }
  // ★「＋ ato」は 司さんの 答え待ち★「手の 額の まま」なら yen だけを 返し、上の 7（ato が 無い）も 外す
  //   （入力の 画面の 字「＋ その後」は nyuryoku.html の teRan の 1か所）
  function teTsukau(yen, ato) {
    return yen + ato;
  }
  function teJunHantei(o) {
    const out = { denshi: {}, seikyu: {}, okikae: null, dame: '' };
    const denshiUtta = function (d, dev) {
      return !!(o.denshiUtta[d] && o.denshiUtta[d][dev]);
    };
    out.okikae = function (s, d) {
      const t = out.denshi[d];
      return denshiUtta(d, s.device_id) || !!(t && t[s.device_id] !== undefined);
    };
    const edBy = {};
    (o.edits || []).forEach(function (e) {
      if (e && e.shift_id) edBy[e.shift_id] = e;
    });
    const kinmu = {}; // 日|車 → 数える 勤務が 在る
    const seikyuUtta = {}; // 日|車 → 請求の 回の 欄に 打って ある
    const furui = {}; // 日|車 → 古い denshi_yen が 在る（外した 回も＝paysTsukuru が 足す 物と 同じ）
    (o.shifts || []).forEach(function (s) {
      if (!s) return;
      const e = edBy[s.shift_id];
      if (e && o.num(e.denshi_yen)) furui[o.dateOf(s.started_at) + '|' + s.device_id] = true;
      const d = o.kinmuHi(s);
      if (!d) return;
      kinmu[d + '|' + s.device_id] = true;
      if (o.seikyuUtta(e)) seikyuUtta[d + '|' + s.device_id] = true;
    });
    (o.manualDays || []).forEach(function (m) {
      if (!m || !m.device_id || !m.work_date) return;
      const d = String(m.work_date).slice(0, 10);
      const k = d + '|' + m.device_id;
      if (!o.ireru(d)) return;
      const kimeru = function (hako, na, x) {
        x.kinmu = kinmu[k];
        const ban = teJunBan(x);
        if (ban === 6 || ban === 7) {
          // 0円に 倒さない
          if (!out.dame) out.dame = na + 'の額を読めません（' + hiSha(d, m.device_id, o.na) + '）';
        } else if (ban === 8) (hako[d] = hako[d] || {})[m.device_id] = teTsukau(x.yen, x.ato);
      };
      kimeru(out.denshi, '電子決済', {
        utta: denshiUtta(d, m.device_id),
        yen: o.num(m.denshi_yen),
        furui: furui[k],
        jun: m.denshi_jun,
        ato: m.denshi_ato,
      });
      kimeru(out.seikyu, '請求書', {
        utta: seikyuUtta[k],
        yen: o.num(m.seikyu_yen),
        jun: m.seikyu_jun,
        ato: m.seikyu_ato,
      });
    });
    return out;
  }

  // ★★入力の 画面の 1車日★★ 2027-01-02 M1c-c（紙 sadame_m1c_c_v8.md）＝順と 使う 額（上と 同じ teJunBan・teTsukau）
  //   o＝{ shifts（その 車日の 全部の 回・外した 回も）, edits（shift_id → 行）, te（手の 行｜無し）, num,
  //        denshiUtta(e), seikyuUtta(e), seikyuMeter(shift_id)＝メーターの 請求書（読めない＝null）,
  //        yomenai＝手の 行を 読み直せなかった（手の 額が 在る 項目は 順6） }
  //   返り＝{ denshi, seikyu, kara }。項目＝{ jun, te（手の 額）, ato, furui, uchi（打った 額の 和）, yen（使う 額・出ない＝null） }
  //   kara(項目, ids)＝ids の 欄を 空に した 時の 車日の 額 − 他の 回の 欄の 額（出ない＝null）
  function teShaHi(o) {
    const edit = function (s) {
      return (o.edits && o.edits[s.shift_id]) || null;
    };
    const zen = (o.shifts || []).filter(function (s) {
      return s && s.shift_id;
    });
    const kinmu = zen.filter(function (s) {
      return s.excluded !== true;
    });
    // 古い denshi_yen は 外した 回も（paysTsukuru が 足す 物と 同じ）
    const furui = zen.reduce(function (a, s) {
      const e = edit(s);
      return a + (e ? o.num(e.denshi_yen) : 0);
    }, 0);
    const HITOHI = '0000-00-00'; // 1日だけ 渡って 来る＝日は 見ない
    const M = meterHiTsukuru(
      kinmu,
      function () {
        return HITOHI;
      },
      function () {
        return true;
      }
    );
    const meter = {
      denshi: M.dame ? null : M.hi[HITOHI] || 0,
      seikyu: kinmu.reduce(function (a, s) {
        const v = o.seikyuMeter(s.shift_id);
        return a === null || v === null ? null : a + o.num(v);
      }, 0),
    };
    const KOU = {
      denshi: { retsu: 'denshi_uchi_yen', utta: o.denshiUtta },
      seikyu: { retsu: 'seikyu_yen', utta: o.seikyuUtta },
    };
    const koumoku = function (k, karaIds) {
      const uttaKai = kinmu.filter(function (s) {
        return KOU[k].utta(edit(s)) && !(karaIds && karaIds.indexOf(s.shift_id) >= 0);
      });
      const t = o.te || {};
      const x = {
        te: o.num(t[k + '_yen']),
        ato: t[k + '_ato'],
        furui: k === 'denshi' ? furui : 0,
        uchi: uttaKai.reduce(function (a, s) {
          return a + edit(s)[KOU[k].retsu];
        }, 0),
        yen: null,
      };
      x.jun = teJunBan({
        kinmu: kinmu.length > 0,
        utta: uttaKai.length > 0,
        yen: x.te,
        furui: x.furui,
        jun: t[k + '_jun'],
        ato: x.ato,
      });
      if (o.yomenai && x.te) x.jun = 6;
      if (x.jun === 8) x.yen = teTsukau(x.te, x.ato);
      else if (x.jun === 2) x.yen = x.uchi + x.furui;
      else if (x.jun >= 3 && x.jun <= 5 && meter[k] !== null) x.yen = meter[k] + x.furui;
      return x;
    };
    return {
      denshi: koumoku('denshi'),
      seikyu: koumoku('seikyu'),
      kara: function (k, ids) {
        const x = koumoku(k, ids);
        return x.yen === null ? null : x.yen - x.uchi;
      },
    };
  }

  // ★★日ごとの 請求書／電子決済（PAYS）★★（元 shukei.html recalc の 塊・2026-09-06〜12-19 の 決まりは そのまま・M1 だけ 変えた）
  //   o＝{ shifts, edits, manualDays, gyoumuSeikyu（RAW.*）, ctxByDate（CTX.byDate・その年の 日だけ＝CTX_KYU で ない）,
  //        meisaiHi, kaishaKazu, tsukiNoHi, tsukiKagi, kikanStart, year, denshiHi, pp, meterHi, uchi,
  //        basePays（PAYMENTS）, num, dateOf, kinmuHi（PayrollDaily.kinmuHi）, seikyuUtta,
  //        te（teJunHantei の 返り・meterHi は この okikae で 作った 物） }
  //   返り＝{ pays, kuichigai, uriNashi, shaHi, kurumaNoHi }
  //   ★鍵が 1つでも 無い・kaishaKazu が 数で ない・関数で ない ⇒ throw★
  const PAYS_KEYS = [
    'shifts',
    'edits',
    'manualDays',
    'gyoumuSeikyu',
    'ctxByDate',
    'meisaiHi',
    'kaishaKazu',
    'tsukiNoHi',
    'tsukiKagi',
    'kikanStart',
    'year',
    'denshiHi',
    'pp',
    'meterHi',
    'uchi',
    'basePays',
    'num',
    'dateOf',
    'kinmuHi',
    'seikyuUtta',
    'te',
  ];
  const PAYS_FN = [
    'tsukiNoHi',
    'tsukiKagi',
    'kikanStart',
    'num',
    'dateOf',
    'kinmuHi',
    'seikyuUtta',
  ];
  function paysTsukuru(o) {
    if (!o || typeof o !== 'object') throw new Error('KaneHi.paysTsukuru: o が ありません');
    PAYS_KEYS.forEach(function (k) {
      if (!(k in o) || o[k] === undefined)
        throw new Error('KaneHi.paysTsukuru: ' + k + ' が ありません');
    });
    PAYS_FN.forEach(function (k) {
      if (typeof o[k] !== 'function')
        throw new Error('KaneHi.paysTsukuru: ' + k + ' が 関数で ありません');
    });
    if (typeof o.kaishaKazu !== 'number' || !isFinite(o.kaishaKazu))
      throw new Error('KaneHi.paysTsukuru: kaishaKazu が 数で ありません');
    if (!Array.isArray(o.basePays))
      throw new Error('KaneHi.paysTsukuru: basePays が 配列で ありません');
    if (!o.te || !o.te.denshi || !o.te.seikyu || o.te.dame)
      throw new Error('KaneHi.paysTsukuru: te（手の 額の 判じ）が 読めません');
    const pays = o.basePays.slice();
    // ★★日ごとが 在る 月は 日ごとを 使う（二重に 数えない）★★ 2026-09-06
    //   ★司さん★「毎日 入れれるように しろ」
    //   ★前に 入れた 月ごとの 分は 消していません★ので、
    //   ★その月に 日ごとが 1件でも 在れば 月ごとは 使わない★
    // ★★車ごとの 電子決済★★ 2026-09-11（司さん「車毎に 出す」）
    //   ★走った 車★ … dk_shift_edits（業務の 日で 数える）
    //   ★走っていない 車★ … dk_manual_days
    //   ★お金の 計算式は 変えていません★＝今まで通り 足すだけ
    // ★shift_id から 業務を 引く★（日の 切り方は PayrollDaily.dateOf の 1か所）
    const SHIFT_BY_ID = {};
    (o.shifts || []).forEach(function (x) {
      if (x && x.shift_id) SHIFT_BY_ID[x.shift_id] = x;
    });
    // ★★手入力の 日と メーターの 勤務は 足さない★★ 2027-01-02 M1（司さん「電子決済・請求書は足さない・最後に直した物が正」）
    //   同じ 車・同じ 日に 数える 勤務が 在る ⇒ ここでは 足さない（手が 後の 車日だけ o.te の 額で 置き換える・M1c-b）
    //   条件は 給料の fromMeter と 同じ 1本（PayrollDaily.kinmuHi）。device_id の 無い 手の 行は 今まで 通り 足す
    const kinmu = {};
    (o.shifts || []).forEach(function (x) {
      const d = o.kinmuHi(x);
      if (d) kinmu[d + '|' + x.device_id] = true;
    });
    const meterAru = function (m) {
      return !!m.device_id && kinmu[String(m.work_date).slice(0, 10) + '|' + m.device_id] === true;
    };
    const kurumaNoHi = {};
    const shirushi = {}; // 額は 足さないが「車ごとが 在る 月」の 印は 残す 日（無いと 日・月まとめの 額が 起きる）
    (o.edits || []).forEach(function (e) {
      if (!e || !e.denshi_yen) return;
      const sh = SHIFT_BY_ID[e.shift_id];
      if (!sh) return;
      const d = o.dateOf(sh.started_at);
      if (!d) return;
      kurumaNoHi[d] = (kurumaNoHi[d] || 0) + o.num(e.denshi_yen);
    });
    (o.manualDays || []).forEach(function (m) {
      if (!m || !m.denshi_yen || !m.work_date) return;
      const d = String(m.work_date).slice(0, 10);
      if (meterAru(m)) {
        shirushi[d] = true;
        return;
      }
      kurumaNoHi[d] = (kurumaNoHi[d] || 0) + o.num(m.denshi_yen);
    });

    // ★★請求書（日ごと）＝入力で 打った 額 か 請求書アプリの 明細★★ 2026-10-06
    //   ★司さん「両方に 対応しろ」★
    //   ★その日 どこかの 車に 打った 額が 在れば その日は 打った 額の 合計★／無ければ 明細の 合計
    //   （打った 額と 明細は 鍵で 繋がらない＝両方 足すと 同じ 請求書が 二重に なる・対立役 10-06）
    //   ★下がるのは 現金だけ★（売上・給料は 下げない＝Excel の 式・司さん 1A）
    // ★★2026-10-30 打っていない 車は メーターで 請求書を 押した 額★★（司さん 10-29「請求書も自動で反映されるようにしろ」）
    //   決まり＝★車×日★：その 車の その 日の 回の どれかに 打って あれば 打った 額の 合計（空の 回は 0）、
    //   どれにも 打って いなければ メーターの 額（窓 dk_meisai_gyoumu_goukei・明細の 日＝業務の 日の 分だけ）。
    //   ★1台も 打っていない 日は 今まで 通り 明細の 日の 合計★（車に 結べない 手入れの 明細も 入る）
    //   ★打った 日は Σ車＋手で 入れた 日★＝車に 結べない 明細は 入らない（事務所が 車に 打つ 形・本番 10-30 実測 8日中 6日）
    //   空＝null（メーター）・0＝この 車は 請求書 なし（js/jippi-hozon.js yomuSeikyu）
    const gyoMeter = {};
    (o.gyoumuSeikyu || []).forEach(function (g) {
      const sh = g && SHIFT_BY_ID[g.shift_id];
      if (!sh || o.dateOf(sh.started_at) !== String(g.date).slice(0, 10)) return;
      gyoMeter[g.shift_id] = (gyoMeter[g.shift_id] || 0) + o.num(g.goukei);
    });
    const edBy = {};
    (o.edits || []).forEach(function (e) {
      if (e && e.shift_id) edBy[e.shift_id] = e;
    });
    const shaHi = {}; // 日 → 車 → { utta, ji（打った 額）, meter }
    (o.shifts || []).forEach(function (x) {
      if (!x || !x.shift_id || x.excluded === true) return;
      const d = o.dateOf(x.started_at);
      if (!d) return;
      const hi = (shaHi[d] = shaHi[d] || {});
      const c = (hi[x.device_id] = hi[x.device_id] || { utta: false, ji: 0, meter: 0 });
      const e = edBy[x.shift_id];
      if (o.seikyuUtta(e)) {
        c.utta = true;
        c.ji += e.seikyu_yen;
      }
      c.meter += gyoMeter[x.shift_id] || 0;
    });
    // ★手の 額を 使う 車日＝「打った」車日と 同じ 道★（明細の 日の 合計で なく 車ごとに 数える）M1c-b
    Object.keys(o.te.seikyu).forEach(function (d) {
      Object.keys(o.te.seikyu[d]).forEach(function (dev) {
        Object.assign(shaHi[d][dev], { utta: true, ji: o.te.seikyu[d][dev] });
      });
    });
    const utta = {};
    const meterHi = {}; // 打った 日の 車に 結べた メーターの 額（知らせの 内訳）
    Object.keys(shaHi).forEach(function (d) {
      const cs = shaHi[d];
      const aru = Object.keys(cs).some(function (k) {
        return cs[k].utta;
      });
      // 会社が 2つ 以上＝明細の 日の 額は 使えない（どの 会社の 物か 決められない）＝どの 日も 車ごとの 額で 数える
      if (!aru && o.kaishaKazu <= 1) return;
      let g = 0;
      let mg = 0;
      Object.keys(cs).forEach(function (k) {
        g += cs[k].utta ? cs[k].ji : cs[k].meter;
        mg += cs[k].meter;
      });
      utta[d] = g;
      meterHi[d] = mg;
    });
    (o.manualDays || []).forEach(function (m) {
      if (!m || !o.num(m.seikyu_yen) || !m.work_date) return;
      if (meterAru(m)) return; // ★行ごと 飛ばす＝その 日を「打った 日」に しない★ M1
      const d = String(m.work_date).slice(0, 10);
      if (utta[d] === undefined) {
        // 手で 入れた 日だけ 打った 日＝メーターの 車は 空＝メーターの 額（本番 10-30 は 0行）
        const cs = shaHi[d] || {};
        utta[d] = 0;
        meterHi[d] = 0;
        Object.keys(cs).forEach(function (k) {
          utta[d] += cs[k].meter;
          meterHi[d] += cs[k].meter;
        });
      }
      utta[d] += o.num(m.seikyu_yen);
    });
    const kuichigai = [];
    const seikyuHi = {};
    // ★★明細は ★売上が 在る 日だけ★ 使う★★（対立役 10-06）
    //   請求書アプリは 1月から 在るが ダイコメの 売上は 8月から＝売上の 無い 日の 明細を 引くと 現金が マイナスに なる。
    //   ★売上の 在る 月の 中で 売上の 無い 日★の 明細は 数えず 知らせに 出す（売上の 入れ忘れの 合図）。
    const uriHi = {};
    const uriTsuki = {};
    Object.keys(o.ctxByDate || {}).forEach(function (d) {
      let g = 0;
      Object.keys(o.ctxByDate[d]).forEach(function (dev) {
        g += o.num(o.ctxByDate[d][dev].sales);
      });
      if (g > 0) {
        uriHi[d] = true;
        uriTsuki[o.tsukiKagi(d)] = true; // ★会社の 期間の 月★
      }
    });
    const uriNashi = [];
    // ★知らせも その年の 期間の 日だけ★ 2026-10-25（前は 前の 年の 12月 等の 日が 知らせに 混ざった＝お金は 下の 門で 既に 除いて いた）
    Object.keys(o.meisaiHi).forEach(function (d) {
      if (!o.meisaiHi[d] || !o.tsukiNoHi(d)) return;
      if (!uriHi[d]) {
        if (uriTsuki[o.tsukiKagi(d)]) uriNashi.push({ hi: d, meisai: o.meisaiHi[d] });
        return;
      }
      seikyuHi[d] = o.meisaiHi[d];
    });
    Object.keys(utta).forEach(function (d) {
      if (o.meisaiHi[d] && o.meisaiHi[d] !== utta[d] && o.tsukiNoHi(d)) {
        kuichigai.push({
          hi: d,
          utta: utta[d],
          meisai: o.meisaiHi[d],
          // 車に 結べない 請求書アプリの 額（手で 足した 明細・別の 日へ 動かした 明細 等）
          musubenai: Math.max(0, o.meisaiHi[d] - (meterHi[d] || 0)),
        });
      }
      seikyuHi[d] = utta[d];
    });
    Object.keys(seikyuHi).forEach(function (d) {
      if (!o.tsukiNoHi(d) || !seikyuHi[d]) return; // ★その年の 期間の 日だけ★
      pays.push({ pay_date: d, invoice_yen: seikyuHi[d], denshi_yen: 0 });
    });
    // 打った 額（回の 欄）＋手の 額を 使う 車日 M1c-b
    const uchi = Object.assign({}, o.uchi);
    Object.keys(o.te.denshi).forEach(function (d) {
      Object.keys(o.te.denshi[d]).forEach(function (dev) {
        uchi[d] = (uchi[d] || 0) + o.te.denshi[d][dev];
      });
    });
    // ★電子決済★＝手入力（車＞日＞月）＋メーター分（2026-12-15 B・denshiPaysTsukuru の 1か所）
    denshiPaysTsukuru({
      kuruma: kurumaNoHi,
      shirushi: shirushi,
      hiDe: o.denshiHi,
      pp: o.pp,
      meter: o.meterHi,
      uchi: uchi,
      tsukiNoHi: o.tsukiNoHi,
      tsukiKagi: o.tsukiKagi,
      kikanStart: o.kikanStart,
      year: o.year,
    }).forEach(function (p) {
      pays.push(p);
    });
    return {
      pays: pays,
      kuichigai: kuichigai,
      uriNashi: uriNashi,
      shaHi: shaHi,
      kurumaNoHi: kurumaNoHi,
    };
  }

  // ★★売上表（uriage.html）が 月次集計と 同じ お金の 元を 読む★★ 2026-12-20 U2b1（紙 reports/daikome_uriage_a4_u2b1_v4.1 R4）
  //   読みの 組み立てだけ（試験で 本物の DKSession.softList を 動かす 為に ここに 置く）。数は 変えない
  //   o = { DK, sess, kara, made（'YYYY-MM-DD'・made 未満）, from, to（業務の 始まりの 幅）, kaishaDake, kaishaKazu, st }
  //   返り＝[meisai, gyoumu, monthEx, dayEx, sen, ochi, mitaSen]。読めない 物は st.failed に 数える（0円に 倒さない）
  function uriageYomu(o) {
    const DK = o.DK;
    const S = o.sess;
    const st = o.st;
    const kd = o.kaishaDake;
    const hab = '&date=gte.' + o.kara + '&date=lt.' + o.made;
    // 請求書アプリの 明細の 日ごと（会社で 絞らない＝窓に company_id が 無い・2社 以上は [] ＝shukei meisaiZenbu）
    const meisai =
      o.kaishaKazu > 1
        ? Promise.resolve([])
        : DK.softList(
            S,
            'dk_meisai_hi_goukei?select=date,goukei' + hab + '&order=date.asc&limit=1000',
            st
          ).then(function (r) {
            const a = Array.isArray(r) ? r : [];
            if (a.length >= 1000) {
              st.failed++;
              return [];
            }
            return a;
          });
    // メーターで 請求書を 押した 額（業務ごと・会社で 絞らない＝shukei gyoumuZenbu）★順番は 鍵★
    const gyoumu = DK.softList(
      S,
      'dk_meisai_gyoumu_goukei?select=shift_id,date,goukei,saigo' +
        hab +
        '&order=shift_id.asc,date.asc&limit=200000',
      st
    );
    const monthEx = DK.softList(S, kd('dk_month_extras?select=*&limit=200'), st);
    const dayEx = DK.softList(
      S,
      kd(
        'dk_day_extras?select=*&pay_date=gte.' +
          o.kara +
          '&pay_date=lt.' +
          o.made +
          '&order=pay_date.asc&limit=5000'
      ),
      st
    );
    // 電子決済の 打った 額の 列（在る／無い＝400 かつ 42703 だけ／読めない）＝shukei denshiSenHakaru
    const senHakaru = function (retsu) {
      return DK.rest(S, kd('dk_shift_edits?select=' + retsu + '&limit=1'))
        .then(function (x) {
          if (x && x.ok) return 'aru';
          if (!x || x.status !== 400) return 'yomenai';
          return x.json().then(
            function (j) {
              return j && j.code === '42703' ? 'nai' : 'yomenai';
            },
            function () {
              return 'yomenai';
            }
          );
        })
        .catch(function () {
          return 'yomenai';
        });
    };
    const sen = senHakaru('denshi_uchi_yen');
    const mitaSen = senHakaru('seikyu_mita'); // 打った 時に 見ていた メーターの 控え M2b1
    // 空に 戻せなかった 印＝shukei res[20] と 同じ
    const ochi = DK.rest(
      S,
      kd(
        'dk_shifts?select=shift_id,denshi_uchi_ochi_at&denshi_uchi_ochi_at=not.is.null' +
          '&started_at=gte.' +
          encodeURIComponent(o.from) +
          '&started_at=lt.' +
          encodeURIComponent(o.to) +
          '&order=shift_id.asc&limit=5000'
      )
    )
      .then(function (x) {
        return x && x.ok ? x.json() : 'yomenai';
      })
      .then(function (j) {
        return Array.isArray(j) && j.length < 5000 ? j : 'yomenai';
      })
      .catch(function () {
        return 'yomenai';
      });
    return Promise.all([meisai, gyoumu, monthEx, dayEx, sen, ochi, mitaSen]);
  }

  const api = {
    meterHiTsukuru: meterHiTsukuru,
    denshiKurumaHi: denshiKurumaHi,
    denshiPaysTsukuru: denshiPaysTsukuru,
    uriageHi: uriageHi,
    seikyuMitaHantei: seikyuMitaHantei,
    seikyuMitaTsukuru: seikyuMitaTsukuru,
    teJunHantei: teJunHantei,
    teShaHi: teShaHi,
    paysTsukuru: paysTsukuru,
    uriageYomu: uriageYomu,
  };
  /* eslint-disable no-undef */
  if (global) global.KaneHi = api;
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);
