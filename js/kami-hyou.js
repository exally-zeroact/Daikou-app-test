'use strict';
// ============================================================
// ★★紙の 中身（9種）— ★どの画面も この1本から 組む★★★ 2026-09-25
//
//   ★司さんが 決めた 事（この 順に 効く）★
//     ・売上表は ★お金の 欄だけ★（売上／現金／請求書／電子決済／経費）
//     ・★回数と 距離は 別の 紙★
//     ・日付の 横に ★曜日★／★日曜の 列だけ 薄い 赤★（土曜は 付けない）
//     ・金額は ★円のまま★（千円に しない）
//     ・給料表は ★月ごと／年ごと／日ごと全員／個別★
//
//   ★渡す 物（ぜんぶ 呼ぶ側が 作る＝ここに 焼き付けない）★
//     k = { name, year, month, settings:{period_start_day, period_days, reserve_pool_rate},
//           kinds:[{label, hiku}], denshi:true/false }
//
//   ★1枚に 入る 数は js/kami-kumu.js の HITO_1MAI / KURUMA_2RETSU★（実測の 値）
//   ★見張り★ tests/unit/kami-hyou.test.js
// ============================================================

(function (global) {
  /* eslint-disable no-undef */
  const K = global.KamiKumu || (typeof require === 'function' ? require('./kami-kumu.js') : null);
  /* eslint-enable no-undef */

  function en(v) {
    return K.en(v);
  }
  function esc(s) {
    return K.esc(s);
  }
  function n(v) {
    const x = Number(v);
    return isFinite(x) ? x : 0;
  }
  // ★★給料の 合計は 払う回ごとに 人ごとの 額を 丸めてから 足す★★ 2026-10-23 件G
  //   （明細の 差引支給と 同じ。決まりは js/payroll-daily.js の haraiGaku）
  function maru(v) {
    return Math.round(n(v));
  }
  function kikanKei(p) {
    return ((p && p.kikan) || []).reduce(function (x, y) {
      return x + maru(y);
    }, 0);
  }
  // ★日の 欄の 和と 合計の 1円の ずれの 注記は 紙に 出さない★ 2026-10-23（司さん「たまに赤丸の説明書きがいらない」）
  function km(v) {
    return v === null || v === undefined
      ? '<span class="z">—</span>'
      : n(v).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  // 上の 札の 距離に 単位を 付ける（無い 時の「—」は その まま）
  function kmTani(h) {
    return moji(h) === '—' ? h : h + ' km';
  }
  function kaz(v) {
    return v === null || v === undefined || n(v) === 0
      ? '<span class="z">—</span>'
      : Math.round(n(v)).toLocaleString('ja-JP');
  }
  // ★会社の 締めの 期間の 字★ 2026-10-24（20日締めの 10月 ⇒「2026年 10月（9/21 〜 10/20）」・末日の 会社は 今まで 通り）
  function ym(k) {
    return k.year + '年 ' + k.month + '月' + (k.kikanJi ? '（' + k.kikanJi + '）' : '');
  }

  // ★★画面の 表（uriage.html の 案1）に 渡す 字★★ 2026-12-27 J8a
  //   紙の マスと 同じ 変数から 作る（画面は 数えない・紙の HTML は 変えない）。印だけ 外す
  function moji(h) {
    return String(h).replace(/<[^>]*>/g, '');
  }
  // 字と 丸めた 数（su は 印を 付けるか・表を 出すか だけに 使う）
  function gk(ji, v) {
    return { ji: moji(ji), su: Math.round(n(v)) };
  }
  // ★画面の 空の 印は「—」1つ★ 2027-01-02（記録の 無い 日・月。紙の 字は 変えない）
  const NASHI = '—';
  // 回数・距離の 画面の 行：3つとも 0＝走った 記録が 無い ⇒ 全部「—」（日ごとの 表と 同じ）
  function gKyori(o, v) {
    const x = o || {};
    return v.map(n(x.kaisuu) || n(x.jissha) || n(x.sou) ? moji : () => NASHI);
  }
  // 回数・距離の 画面の 合計：回数の 0 も 距離と 同じく 数字で 出す（「— / 0.0 km」に しない）
  function gKyoriKei(v) {
    const j = v.map(moji);
    if (j[0] === NASHI && j[1] !== NASHI) j[0] = '0';
    return j;
  }
  // 画面の「メーターの合計」＝売上＋経費（月次集計と 同じ 数）。売上が 無い 時は 売上と 同じ 印
  //   ★売上表の 紙には 出さない★（12-20 司さん＝紙に 経費の 行は 足さない）
  function gkMeter(d) {
    const aru = d.uriage !== null && d.uriage !== undefined;
    const su = n(d.uriage) + n(d.keihi);
    return gk(en(aru ? su : d.uriage), su);
  }
  // 日の 行の 頭＝「12/21（月）」と 日曜の 印
  function hiAtama(iso) {
    const y = +iso.slice(0, 4);
    const m = +iso.slice(5, 7);
    const dd = +iso.slice(8, 10);
    return {
      hi: m + '/' + dd,
      yb: '（' + K.YOUBI[K.youbi(y, m, dd)] + '）',
      nichi: !!K.nichiyo(y, m, dd),
    };
  }

  // ── ①月次集計（A4縦）──────────────────────────────
  function getsuji(k, d) {
    const hiku = (k.kinds || [])
      .filter(function (x) {
        return x.hiku;
      })
      .map(function (x) {
        return x.label;
      });
    // ★画面の 案1（shukei.html）に 渡す 字★ 2026-12-27 J9b
    //   紙の マスと 同じ 変数から 作る＝ji（字）と su（紙と 同じ 丸めの 数・引く 字を 付けるか だけに 使う）
    const dai = ym(k);
    const meterSu = n(d.uriage) + n(d.keihi);
    const uriage = en(d.uriage);
    const keihi = en(d.keihi);
    const meter = en(meterSu);
    const seikyu = en(d.seikyu);
    const denshi = en(d.denshi);
    const genkin = en(d.genkin);
    const kyuryo = en(d.kyuryo);
    const nokori = en(d.nokori);
    let h =
      K.atama(k, '月次集計', dai) +
      '<div class="big">' +
      K.box('売上', uriage) +
      K.box('給料', kyuryo) +
      K.box('会社に残る分', nokori, true) +
      '</div>';

    h +=
      '<h2>① 売上</h2>' +
      K.hyou(
        ['<th>項目</th>', '<th>金額</th>', '<th>内訳</th>'],
        [
          '<tr><td>売上</td><td>' + uriage + '</td><td></td></tr>',
          '<tr><td>経費</td><td>' +
            keihi +
            '</td><td class="uw">' +
            (hiku.length ? esc(hiku.join('・')) : 'なし') +
            '</td></tr>',
          '<tr><td>請求書</td><td>' + seikyu + '</td><td class="uw">あとで入る</td></tr>',
          '<tr><td>電子決済</td><td>' +
            denshi +
            '</td><td class="uw">' +
            (k.denshi ? 'あとで入る' : 'なし') +
            '</td></tr>',
        ],
        '<tr class="sum"><td>現金</td><td>' + genkin + '</td><td></td></tr>'
      );

    const tsumi = n(d.tsumitate);
    const tsumitate = en(tsumi);
    const ritsu = n((k.settings || {}).reserve_pool_rate) * 100;
    const ritsuJi = ritsu ? '（' + Math.round(ritsu * 10) / 10 + '%）' : '';
    h +=
      '<div class="futatsu"><div><h2>② 給料</h2>' +
      // ★月の 合計 1行だけ★ 2027-01-01 J9f 司さん「月次の給料はまとめて見せたんでええやろ？」＝締めの 形が 何でも 同じ
      K.hyou(
        ['<th>項目</th>', '<th>金額</th>'],
        [],
        '<tr class="sum"><td>合計</td><td>' + kyuryo + '</td></tr>'
      ) +
      '</div><div><h2>③ 会社に残る分</h2>' +
      K.hyou(
        ['<th>項目</th>', '<th>金額</th>'],
        [
          // ★2026-12-24 KEIHI-GYOU★ 司さん「経費の欄も付け加えて計算して」。
          //   d.uriage は もう 経費を 引いた 後＝上に メーターの合計を 出す（売上から もう1回 引くと 二重引き）
          '<tr><td>メーターの合計</td><td>' + meter + '</td></tr>',
          '<tr><td>− 経費</td><td>' + keihi + '</td></tr>',
          '<tr><td>売上</td><td>' + uriage + '</td></tr>',
          '<tr><td>− 給料</td><td>' + kyuryo + '</td></tr>',
          '<tr><td>− 積立' + ritsuJi + '</td><td>' + tsumitate + '</td></tr>',
        ],
        '<tr class="sum"><td>会社に残る分</td><td>' + nokori + '</td></tr>'
      ) +
      '</div></div>';

    const cars = d.cars || [];
    const gCars = []; // 画面の 車ごと（名前は 生の 字＝画面は textContent で 書く）
    const rows = cars.map(function (c) {
      const cu = en(c.uriage);
      const cj = en(c.jippi);
      gCars.push({ na: c.name, uriage: moji(cu), keihi: moji(cj) });
      return '<tr><td>' + esc(c.name) + '</td><td>' + cu + '</td><td>' + cj + '</td></tr>';
    });
    const sum = '<tr class="sum"><td>合計</td><td>' + uriage + '</td><td>' + keihi + '</td></tr>';
    const ths = ['<th>車</th>', '<th>売上</th>', '<th>経費</th>'];
    h +=
      '<h2>④ 車ごと</h2>' +
      (cars.length < K.KURUMA_2RETSU
        ? K.hyou(ths, rows, sum)
        : '<div class="nibun"><div>' +
          K.hyou(ths, rows.slice(0, Math.ceil(rows.length / 2))) +
          '</div><div>' +
          K.hyou(ths, rows.slice(Math.ceil(rows.length / 2)), sum) +
          '</div></div>');

    h += K.ashi(k, '月次集計', dai);
    const bou = [n(d.nokori), n(d.kyuryo), tsumi]; // 帯の 幅だけ（字に しない）
    const gamen = {
      dai: dai,
      uriage: gk(uriage, d.uriage),
      keihi: gk(keihi, d.keihi),
      meter: gk(meter, meterSu),
      genkin: gk(genkin, d.genkin),
      seikyu: gk(seikyu, d.seikyu),
      denshi: gk(denshi, d.denshi),
      kyuryo: gk(kyuryo, d.kyuryo),
      tsumitate: gk(tsumitate, tsumi),
      nokori: gk(nokori, d.nokori),
      ritsuJi: ritsuJi,
      cars: gCars,
      // 赤字の 月・売上 0 の 月は 帯を 出さない（null）
      bou:
        n(d.uriage) > 0 &&
        bou.every(function (x) {
          return x >= 0;
        })
          ? bou
          : null,
    };
    return [{ el: K.ita('tate', h), muki: 'tate', gamen: gamen }];
  }

  // ── ②売上表・月ごと（A4横）★お金だけ★ ──────────────
  function uriageTsuki(k, d) {
    const cars = d.cars || [];
    // ★画面（shukei.html の 案1）と 紙は 同じ 変数の 字★ 2026-12-27 J9c
    const dai = ym(k);
    const uriage = en(d.uriage);
    const genkin = en(d.genkin);
    const seikyu = en(d.seikyu);
    const denshi = en(d.denshi);
    const keihi = en(d.keihi);
    let h =
      K.atama(k, '売上表（月ごと）', dai) +
      '<div class="big">' +
      K.box('売上', uriage) +
      K.box('現金', genkin) +
      K.box('請求書', seikyu, true) +
      K.box('電子決済', denshi) +
      K.box('経費', keihi) +
      '</div>';

    // ★★車ごとは「売上」と「経費」だけ★★ 2026-09-25
    //   ★現金／請求書／電子決済は ★車ごとには 無い★★（倉庫の 作りがそう）
    //     ・請求書 … dk_trips の payment_type=invoice を ★日ごと★ に まとめた 物
    //     ・電子決済 … 手入力（月ごと／日ごと／車ごと）を ★日ごと★ に 直した 物
    //     ⇒ GetsujiAgg も 月の 合計でしか 持っていない（pay_date が 鍵）
    //   ★空の 列を 並べると「0円だった」と 読めてしまう★ ので 列ごと 出さない。
    //   ⇒ 現金／請求書／電子決済は ★上の 札★ と ★下の 日ごとの 表★ に 出る。
    const kths = ['<th>車</th>', '<th>売上</th>', '<th>経費</th>'];
    const gCars = [];
    const krows = cars.map(function (c) {
      const cu = en(c.uriage);
      const cj = en(c.jippi);
      gCars.push({ na: c.name, uriage: moji(cu), keihi: moji(cj) });
      return '<tr><td>' + esc(c.name) + '</td><td>' + cu + '</td><td>' + cj + '</td></tr>';
    });
    const ksum = '<tr class="sum"><td>合計</td><td>' + uriage + '</td><td>' + keihi + '</td></tr>';
    h +=
      '<h2>車ごと</h2>' +
      (cars.length < K.KURUMA_2RETSU
        ? '<div class="hanbun">' + K.hyou(kths, krows, ksum) + '</div>'
        : '<div class="nibun"><div>' +
          K.hyou(kths, krows.slice(0, Math.ceil(krows.length / 2))) +
          '</div><div>' +
          K.hyou(kths, krows.slice(Math.ceil(krows.length / 2)), ksum) +
          '</div></div>');

    // ★日ごとは「上に 日付・左に 項目・前半／後半」★（司さん 09-25 給料表で 決めた 形・10-06「日付が上の表はどうなっとんど」）
    const gHi = hibiOf(k).map(function (iso) {
      return Object.assign(hiAtama(iso), { v: [] });
    });
    // 前半・後半の 計＝名前に 期間を 付ける（月の 合計と 読み違えない）・made＝その 半分の 最後の 日の 番
    const gKei = hanbun(k).map(function (x) {
      return { na: x.na.replace('（', 'の計（'), made: x.b, v: [] };
    });
    h += hiGotoYoko(
      k,
      d.hi,
      [
        { name: '売上', key: 'uriage' },
        { name: '現金', key: 'genkin' },
        { name: '請求書', key: 'seikyu' },
        { name: '電子決済', key: 'denshi' },
        { name: '経費', key: 'keihi' },
      ],
      function (hi, r, ji) {
        gHi[hi - 1].v[r] = (d.hi || {})[hi] ? moji(ji) : NASHI;
      },
      function (han, r, ji) {
        gKei[han].v[r] = moji(ji);
      }
    );
    h += K.ashi(k, '売上表（月ごと）', dai);
    const gamen = {
      dai: dai,
      uriage: gk(uriage, d.uriage),
      genkin: gk(genkin, d.genkin),
      seikyu: gk(seikyu, d.seikyu),
      denshi: gk(denshi, d.denshi),
      keihi: gk(keihi, d.keihi),
      meter: gkMeter(d),
      cars: gCars,
      hi: gHi,
      kei: gKei,
    };
    return [{ el: K.ita('yoko', h), muki: 'yoko', gamen: gamen }];
  }

  // ── ③売上表・年ごと（A4縦）─────────────────────────
  // 年の 紙の 月の 行（12行・無い 月は 空の 印）＝紙の マスと 画面の 字を 同じ 変数から
  //   ji(月の 物か null) … マスの 字の 並び／gTsuki … 画面の 行を 入れる 箱
  //   gJi(月の 物, マスの 字)… 画面の 字（無ければ 紙と 同じ）
  function nenGyou(tsuki, ji, gTsuki, gJi) {
    const rows = [];
    for (let i = 1; i <= 12; i++) {
      const o = (tsuki || {})[i] || {};
      const v = ji(o);
      gTsuki.push({ na: i + '月', v: gJi ? gJi(o, v) : v.map(moji) });
      rows.push('<tr><td>' + i + '月</td><td>' + v.join('</td><td>') + '</td></tr>');
    }
    return rows;
  }
  function uriageNen(k, d) {
    const okane = function (x) {
      return [en(x.uriage), en(x.genkin), en(x.seikyu), en(x.denshi), en(x.keihi)];
    };
    const dai = k.year + '年';
    const kei = okane(d.total || {});
    const gTsuki = [];
    const rows = nenGyou(d.tsuki, okane, gTsuki);
    const h =
      K.atama(k, '売上表（年ごと）', dai) +
      '<div class="big">' +
      K.box('売上', kei[0]) +
      K.box('現金', kei[1]) +
      K.box('請求書', kei[2], true) +
      '</div>' +
      '<h2>月ごと</h2>' +
      K.hyou(
        [
          '<th>月</th>',
          '<th>売上</th>',
          '<th>現金</th>',
          '<th>請求書</th>',
          '<th>電子決済</th>',
          '<th>経費</th>',
        ],
        rows,
        '<tr class="sum"><td>合計</td><td>' + kei.join('</td><td>') + '</td></tr>'
      ) +
      K.ashi(k, '売上表（年ごと）', dai);
    const gamen = {
      dai: dai,
      tsuki: gTsuki,
      kei: kei.map(moji),
      keihi: gk(kei[4], (d.total || {}).keihi),
      meter: gkMeter(d.total || {}),
    };
    return [{ el: K.ita('tate', h), muki: 'tate', gamen: gamen }];
  }

  // ── ④回数・距離（月ごと）A4横 ★別の 紙★ ────────────
  function soukouTsuki(k, d) {
    const cars = d.cars || [];
    const kei = [kaz(d.kaisuu), km(d.jissha), km(d.sou)];
    let h =
      K.atama(k, '回数・距離（月ごと）', ym(k)) +
      // ★並び★ 2026-12-20（司さん）＝年間の 合計 → その 月 → 日ごと → 車ごと（一番 下）
      nenGoukei(d.nen) +
      (d.nen ? '<h2>' + esc(ym(k)) + '</h2>' : '') +
      '<div class="big">' +
      K.box('回数', kei[0]) +
      K.box('実車距離', kmTani(kei[1])) +
      // ★「迎え・戻り km」は 札も 表の 列も 出さない★ 2026-12-20 札・12-21 列（司さん「おれが消せってゆうたやつやろが」）
      K.box('総走行距離', kmTani(kei[2])) +
      '</div>';
    const ths = ['<th>車</th>', '<th>回数</th>', '<th>実車距離</th>', '<th>総走行距離</th>'];
    const gKuruma = [];
    const rows = cars.map(function (c) {
      const v = [kaz(c.kaisuu), km(c.jissha), km(c.sou)];
      gKuruma.push({
        na: String(c.name === null || c.name === undefined ? '' : c.name),
        v: gKyori(c, v),
      });
      return (
        '<tr><td>' +
        esc(c.name) +
        '</td><td>' +
        v[0] +
        '</td><td>' +
        v[1] +
        '</td><td>' +
        v[2] +
        '</td></tr>'
      );
    });
    const sum =
      '<tr class="sum"><td>合計</td><td>' +
      kei[0] +
      '</td><td>' +
      kei[1] +
      '</td><td>' +
      kei[2] +
      '</td></tr>';
    const gHi = hibiOf(k).map(function (iso) {
      return Object.assign(hiAtama(iso), { v: [] });
    });
    // ★日ごとは「上に 日付・左に 項目・前半／後半」★（司さん 09-25・10-06）
    h += hiGotoYoko(
      k,
      d.hi,
      [
        { name: '回数', key: 'kaisuu', fmt: kaz },
        { name: '実車距離', key: 'jissha', fmt: kmHi },
        { name: '総走行距離', key: 'sou', fmt: kmHi },
      ],
      function (hi, r, ji) {
        gHi[hi - 1].v[r] = moji(ji);
      }
    );
    h +=
      '<h2>車ごと</h2>' +
      (cars.length < K.KURUMA_2RETSU
        ? K.hyou(ths, rows, sum)
        : '<div class="nibun"><div>' +
          K.hyou(ths, rows.slice(0, Math.ceil(rows.length / 2))) +
          '</div><div>' +
          K.hyou(ths, rows.slice(Math.ceil(rows.length / 2)), sum) +
          '</div></div>');
    h += K.ashi(k, '回数・距離（月ごと）', ym(k));
    const gKei = gKyoriKei(kei);
    const gamen = {
      nen: nenGamen(d.nen),
      tsuki: { kaisuu: gKei[0], jissha: gKei[1], sou: gKei[2] },
      hi: gHi,
      kei: gKei,
      kuruma: gKuruma,
    };
    return [{ el: K.ita('yoko', h), muki: 'yoko', gamen: gamen }];
  }

  // ── 売上表（日ごと）A4縦 ── 2026-12-20 U2b2（紙 reports/daikome_uriage_a4_u2b2_v3）
  //   司さん「売上表は A4 縦・日ごとに 現金／請求書／電子決済」＝車ごとの 表は 出さない
  //   ★お金は 月次集計と 同じ 元★（uriage.html の KANE＝js/kane-hi.js の uriageHi）
  //   ★札・合計の 行は 出した 行の 和★（紙の 中で 必ず 足し算が 合う＝別の 元から 持ってこない）
  //   0＝空・マイナスは そのまま・日曜の 行だけ 薄い 赤・税は 出さない
  //   d = { hi:{日の 番:{uriage, keihi, seikyu, denshi, genkin}} }（日の 番＝期間の 何番目の 日・1から）
  function yenKara(v) {
    const r = Math.round(n(v));
    return r === 0 ? '' : r.toLocaleString('ja-JP');
  }
  function uriageTate(k, d) {
    const hibi = hibiOf(k);
    const hi = (d && d.hi) || {};
    const kei = { uriage: 0, keihi: 0, genkin: 0, seikyu: 0, denshi: 0 };
    const gHi = [];
    const bou = []; // 日の 売上（画面の 棒の 高さだけ・字に しない）
    const rows = hibi.map(function (iso, i) {
      const aru = !!hi[i + 1];
      const o = hi[i + 1] || {};
      Object.keys(kei).forEach(function (x) {
        kei[x] += Math.round(n(o[x]));
      });
      const g = Object.assign(hiAtama(iso), {
        v: [yenKara(o.genkin), yenKara(o.seikyu), yenKara(o.denshi)],
      });
      // 画面：記録の 無い 日＝「—」・記録の 在る 日の 0円＝「0」（月次集計の 日ごとと 同じ）。紙は 0＝空の まま
      gHi.push(
        Object.assign({}, g, {
          v: g.v.map(function (x) {
            return aru ? x || '0' : NASHI;
          }),
        })
      );
      bou.push(Math.round(n(o.uriage)));
      return (
        '<tr' +
        (g.nichi ? ' class="nichi"' : '') +
        '><td>' +
        g.hi +
        '<span class="yb">' +
        g.yb +
        '</span></td><td>' +
        g.v[0] +
        '</td><td>' +
        g.v[1] +
        '</td><td>' +
        g.v[2] +
        '</td></tr>'
      );
    });
    const big = en(kei.uriage);
    const goukei = [en(kei.genkin), en(kei.seikyu), en(kei.denshi)];
    const h =
      K.atama(k, '売上表（日ごと）', ym(k)) +
      // ★売上の 箱は 横 1行・濃い 字★ 2026-12-21（司さん 絵の 赤丸「見にくい」＝小さい「売上」・薄い 地・青い 合計）
      '<div class="big uri">' +
      // ★「引いた 実費」の 札は 出さない★ 2026-12-20（司さん 絵の 赤丸＝売上の 紙・計算は 変えない）
      K.box('売上', big, true) +
      '</div>' +
      '<div class="uritate">' +
      K.hyou(
        ['<th>日付</th>', '<th>現金</th>', '<th>請求書</th>', '<th>電子決済</th>'],
        rows,
        '<tr class="sum"><td>合計</td><td>' +
          goukei[0] +
          '</td><td>' +
          goukei[1] +
          '</td><td>' +
          goukei[2] +
          '</td></tr>'
      ) +
      '</div>' +
      K.ashi(k, '売上表（日ごと）', ym(k));
    const gamen = {
      big: moji(big),
      meter: gkMeter(kei),
      keihi: gk(en(kei.keihi), kei.keihi),
      bou: bou,
      hi: gHi,
      kei: goukei.map(moji),
    };
    return [{ el: K.ita('tate', h), muki: 'tate', gamen: gamen }];
  }

  // ★★年間の 合計（その 年の 1月〜 この 月）★★ 2026-12-20（司さん「今年間の合計が分からない」）
  //   nen＝{ year, made（月）, kaisuu, jissha（km）, sou（km） }／読めない＝{ year, made, dame: true }
  //   ★読めない 時は 0 に しない★（「記録を読めないので出せません」と 出す）・nen が 無い 呼び方は 何も 出さない
  function nenJi(nen) {
    return [kaz(nen.kaisuu), km(nen.jissha), km(nen.sou)];
  }
  function nenGamen(nen) {
    if (!nen) return null;
    const g = { year: nen.year, made: nen.made };
    if (nen.dame) return Object.assign(g, { dame: true });
    const v = gKyoriKei(nenJi(nen));
    return Object.assign(g, { kaisuu: v[0], jissha: v[1], sou: v[2] });
  }
  function nenGoukei(nen) {
    if (!nen) return '';
    const dai =
      '<h2>' +
      nen.year +
      '年' +
      (nen.made === 1 ? '1月' : '1月〜' + nen.made + '月') +
      'の合計</h2>';
    if (nen.dame) return dai + '<p class="nen-dame">記録を読めないので出せません</p>';
    // ★上の 札と 同じ 形★ 2026-12-20（司さん「余白が多くて分かりにくい」）
    const v = nenJi(nen);
    return (
      dai +
      '<div class="big">' +
      K.box('回数', v[0]) +
      K.box('実車距離', kmTani(v[1])) +
      K.box('総走行距離', kmTani(v[2])) +
      '</div>'
    );
  }

  // ── ⑤回数・距離（年ごと）A4縦 ─────────────────────
  function soukouNen(k, d) {
    const kyori = function (x) {
      return [kaz(x.kaisuu), km(x.jissha), km(x.sou)];
    };
    const dai = k.year + '年';
    const kei = kyori(d.total || {});
    const gTsuki = [];
    const rows = nenGyou(d.tsuki, kyori, gTsuki, gKyori);
    const h =
      K.atama(k, '回数・距離（年ごと）', dai) +
      '<div class="big">' +
      K.box('回数', kei[0]) +
      K.box('実車距離', kmTani(kei[1])) +
      K.box('総走行距離', kmTani(kei[2])) +
      '</div>' +
      '<h2>月ごと</h2>' +
      K.hyou(
        ['<th>月</th>', '<th>回数</th>', '<th>実車距離</th>', '<th>総走行距離</th>'],
        rows,
        '<tr class="sum"><td>合計</td><td>' + kei.join('</td><td>') + '</td></tr>'
      ) +
      K.ashi(k, '回数・距離（年ごと）', dai);
    const gamen = { dai: dai, tsuki: gTsuki, kei: gKyoriKei(kei) };
    return [{ el: K.ita('tate', h), muki: 'tate', gamen: gamen }];
  }

  // ── ⑥給料表・月ごと（全体）A4横 ───────────────────
  function kyuryoTsuki(k, d) {
    // ★期間の 名前は 画面が 出した 物を 優先★（PayrollPeriod が 実際に 区切った 名前）
    //   ⇒ ★起算日が 21日のような 月をまたぐ 会社でも 列と 中身が ずれない★
    // ★名前の 配列が 来たら 空でも それ★（毎日 払いは 期の 列を 出さない＝空・対立役 10-07 F）
    const ki = Array.isArray(d.namae) ? d.namae : K.kikan(k.year, k.month, k.settings);
    const hito = (d.hito || []).map(function (p) {
      // ★払う回ごとの 額は 明細の 差引支給と 同じ 丸め（人ごと・回ごとに Math.round）★ 2026-10-23 件G
      const a = (p.kikan || []).slice(0, ki.length).map(maru);
      while (a.length < ki.length) a.push(0);
      // ★合計は 期の 列からでなく 全部の 額から★（列を 出さなくても 合計は 消えない）
      const kei = kikanKei(p);
      return { name: p.name, kikan: a, kei: kei, jikan: n(p.jikan) };
    });
    const zen = hito.reduce(function (s, p) {
      return s + p.kei;
    }, 0);
    const jikan = hito.reduce(function (s, p) {
      return s + p.jikan;
    }, 0);
    const h =
      K.atama(k, '給料表（月ごと・全体）', ym(k)) +
      '<div class="big">' +
      K.box('給料合計', en(zen)) +
      K.box('人数', String(hito.length)) +
      K.box('時間合計', km(jikan), true) +
      '</div>' +
      '<h2>人ごと</h2>' +
      K.hyou(
        ['<th>従業員</th>']
          .concat(
            ki.map(function (x) {
              return '<th>' + esc(x) + '</th>';
            })
          )
          .concat(['<th>時間</th>', '<th>合計</th>']),
        hito.map(function (p) {
          return (
            '<tr><td>' +
            esc(p.name) +
            '</td>' +
            p.kikan
              .map(function (v) {
                return '<td>' + en(v) + '</td>';
              })
              .join('') +
            '<td>' +
            km(p.jikan) +
            '</td><td>' +
            en(p.kei) +
            '</td></tr>'
          );
        }),
        '<tr class="sum"><td>合計</td>' +
          ki
            .map(function (_, i) {
              return (
                '<td>' +
                en(
                  hito.reduce(function (s, p) {
                    return s + n(p.kikan[i]);
                  }, 0)
                ) +
                '</td>'
              );
            })
            .join('') +
          '<td>' +
          km(jikan) +
          '</td><td>' +
          en(zen) +
          '</td></tr>'
      ) +
      K.ashi(k, '給料表（月ごと・全体）', ym(k));
    return [{ el: K.ita('yoko', h), muki: 'yoko' }];
  }

  // ── ⑦給料表・年ごと（A4縦）────────────────────────
  function kyuryoNen(k, d) {
    // ★人は employee_id で まとめる★ 2026-10-23 件G（同じ 名前の 2人を 1列に 足さない）
    //   tsuki[月] の 鍵は p.id（無い 時は 名前＝前の 呼び方）
    const na = (d.hito || []).map(function (p) {
      return p.id !== undefined && p.id !== null ? p.id : p.name;
    });
    const naMei = {};
    (d.hito || []).forEach(function (p, i) {
      naMei[na[i]] = p.name;
    });
    const rows = [];
    for (let i = 1; i <= 12; i++) {
      const x = (d.tsuki || {})[i];
      rows.push(
        '<tr><td>' +
          i +
          '月</td>' +
          na
            .map(function (nm) {
              return '<td>' + en(x ? x[nm] : null) + '</td>';
            })
            .join('') +
          '<td>' +
          en(
            x
              ? na.reduce(function (s, nm) {
                  return s + n(x[nm]);
                }, 0)
              : null
          ) +
          '</td></tr>'
      );
    }
    const h =
      K.atama(k, '給料表（年ごと）', k.year + '年') +
      '<h2>月ごと × 人</h2>' +
      K.hyou(
        ['<th>月</th>']
          .concat(
            na.map(function (x) {
              return '<th>' + esc(naMei[x]) + '</th>';
            })
          )
          .concat(['<th>合計</th>']),
        rows,
        '<tr class="sum"><td>合計</td>' +
          na
            .map(function (nm) {
              let s = 0;
              for (let j = 1; j <= 12; j++) {
                const y = (d.tsuki || {})[j];
                if (y) s += n(y[nm]);
              }
              return '<td>' + en(s) + '</td>';
            })
            .join('') +
          '<td>' +
          en(d.zen) +
          '</td></tr>'
      ) +
      K.ashi(k, '給料表（年ごと）', k.year + '年');
    return [{ el: K.ita('tate', h), muki: 'tate' }];
  }

  // ============================================================
  // ★★日付を ★上★ に 並べる 表（前半／後半）★★ 2026-09-25
  //
  //   ★司さん★「上に日付持ってきて前半後半やなかったか？」
  //             「時間の方も金額のように前半後半に分けて」
  //             「両方日付の横に曜日（月、火など）も入れて
  //               ★日曜の列は背景を薄い赤にして★」
  //
  //   ★前は 逆だった★＝行に 日付を 置いていた。
  //     司さんの「日曜の★列★」が 答え★＝日付が 列で ないと
  //     「日曜の 列」という 言い方に ならない。
  //
  //   ★★列の 幅★★ 2026-09-25（司さん「なんで金額の列も自動調整にしとんど
  //     勝手なことすんなぼけ／前半後半で収まるように固定しとけや
  //     ★自動調整は名前しか言うてなかろが★」）
  //     ・日ごとの 列 … ★全部 同じ 幅の 決め打ち★（中身で 伸び縮みさせない）
  //     ・計の 列 ……… 決め打ち
  //     ・名前の 列 …… ★ここだけ 中身の 長さで 決める★
  //     ⇒ 前半（15日）と 後半（16日）で ★日の 列の 幅が 揃う★＝並べて 見比べられる
  //     ⇒ 余った 幅は 名前の 列に 足して ★どちらの 表も 同じ 右端★ で 終わる
  //
  //   rows … [{ name, v:[1日目…末日], fmt }]
  //   sumNa … 渡すと 一番 下に 合計の 行を 付ける（個別は 要らない）
  //   haba … { na, hi, kei, ita }（px・呼ぶ側が 先に 決める）
  // ============================================================
  // ★★日ごとの 表（項目が 行・日付が 列・前半／後半を 縦に 2段）★★ 2026-10-06
  //   司さん「PDFの紙を前に作った時の項目が左日付が上の表はどうなっとんど？」
  //   ＝09-25 に 給料表で 決めた 形（hiYoko）を ★売上表・回数距離の 紙にも★ 使う。
  //   前は 日付を 行に して 左右 2つ 並べていた ⇒ 右の 表の 端が 紙から はみ出して 切れた（10-06 写真）。
  //   hi … { 日: { key: 値 } }／koumoku … [{ name, key, fmt }]
  //   ★合計の 行は 出さない★（違う 項目を 縦に 足しても 意味が 無い）＝項目ごとの「計」の 列で 見る
  // kaku(日の 番, 項目の 番, マスの 字)＝紙の マスに 入れる 字を そのまま 渡す（画面の 表・無くて よい）
  // keiKaku(0＝前半・1＝後半, 項目の 番, 「計」の マスの 字)＝計だけの 別の 口（kaku に 混ぜない＝回数・距離の 紙も kaku を 使う）
  function hiGotoYoko(k, hi, koumoku, kaku, keiKaku) {
    // ★日の 数は 紙の 日の 並び★（会社の 締めの 期間＝k.hibi・無ければ 暦の 月の 末日）2026-10-24
    const last = hibiOf(k).length;
    const naHaba = naHabaOf(
      koumoku.map(function (x) {
        return x.name;
      }),
      11
    );
    const haba = { na: naHaba, hi: hiHabaOf(k, naHaba), kei: KEI_HABA, ita: ITA_YOKO };
    const rows = koumoku.map(function (x) {
      const v = [];
      for (let i = 1; i <= last; i++) {
        const o = (hi || {})[i];
        v.push(o ? o[x.key] : null);
      }
      return { name: x.name, v: v, fmt: x.fmt };
    });
    return hanbun(k)
      .map(function (h, han) {
        const kk =
          keiKaku &&
          function (r, ji) {
            keiKaku(han, r, ji);
          };
        return (
          '<h2>日ごと　' + h.na + '</h2>' + hiYoko(k, h.a, h.b, rows, '日', null, haba, kaku, kk)
        );
      })
      .join('');
  }
  // ★距離の マス★（0 は「—」＝走っていない 日を 0.0 と 見せない）
  function kmHi(v) {
    return n(v) === 0 ? '<span class="z">—</span>' : km(v);
  }

  // ★★紙の 日の 並び★★ 2026-10-07（締めが 月を またぐ 会社＝20日締め・週）
  //   k.hibi（'YYYY-MM-DD' の 並び）が 在れば それ・無ければ その月の 暦の 日
  //   ★日の 箱は「何番目の 日」で 数える★（前は「月の 何日」＝前の月の 日が 重なった・落ちた・対立役 10-07 B）
  //   月3回 等 月の 中で 閉じる 会社は 暦の 日と 同じ 並び＝紙は 1文字も 変わらない
  function hibiOf(k) {
    if (k && Array.isArray(k.hibi) && k.hibi.length) return k.hibi;
    const last = K.matsubi(k.year, k.month);
    const out = [];
    for (let d = 1; d <= last; d++)
      out.push(k.year + '-' + String(k.month).padStart(2, '0') + '-' + String(d).padStart(2, '0'));
    return out;
  }
  // 日付の 字 → その 日の 見出し（その月の 日は「7」・違う 月の 日は「9/28」）
  function hiNoTh(k, iso) {
    const y = +iso.slice(0, 4);
    const m = +iso.slice(5, 7);
    const d = +iso.slice(8, 10);
    if (y === k.year && m === k.month) return K.thHi(y, m, d);
    return K.thHi(y, m, d).replace('>' + d + '<span', '>' + m + '/' + d + '<span');
  }
  function hiNoTd(iso, naka) {
    return K.tdHi(+iso.slice(0, 4), +iso.slice(5, 7), +iso.slice(8, 10), naka);
  }
  function md(iso) {
    return +iso.slice(5, 7) + '/' + +iso.slice(8, 10);
  }

  function hiYoko(k, a, b, rows, midashi, sumNa, haba, kaku, keiKaku) {
    const hibi = hibiOf(k);
    const kazu = b - a + 1;
    // ★★前半と 後半で ★名前の 列も 日の 列も 同じ 幅★★★
    //   ⇒ 縦に 並べた 時に ★列が 縦に 揃う★（司さん「前半後半で収まるように固定しとけや」）
    //   ⇒ 日数が 少ない 側（31日の 月の 後半＝15日）は ★表が その分 短く 終わる★。
    //     余りを 名前の 列に 足すと ★列が 横に ずれて 見比べられない★ ので 足さない。
    const zenHaba = haba.na + haba.hi * kazu + haba.kei;
    const cols =
      '<colgroup><col style="width:' +
      haba.na +
      'px">' +
      new Array(kazu + 1).join('<col style="width:' + haba.hi + 'px">') +
      '<col style="width:' +
      haba.kei +
      'px"></colgroup>';

    const ths = ['<th>' + esc(midashi) + '</th>'];
    for (let d = a; d <= b; d++) ths.push(hiNoTh(k, hibi[d - 1]));
    ths.push('<th>計</th>');

    const tate = [];
    for (let d = a; d <= b; d++) tate.push(0);
    let zen = 0;

    const trs = rows.map(function (r, ri) {
      const f = r.fmt || en;
      let s = 0;
      const tds = [];
      for (let d = a; d <= b; d++) {
        const v = n((r.v || [])[d - 1]);
        s += v;
        tate[d - a] += v;
        const ji = f(v);
        if (kaku) kaku(d, ri, ji);
        tds.push(hiNoTd(hibi[d - 1], ji));
      }
      zen += s;
      const keiJi = f(s);
      if (keiKaku) keiKaku(ri, keiJi);
      return '<tr><td>' + esc(r.name) + '</td>' + tds.join('') + '<td>' + keiJi + '</td></tr>';
    });

    const f0 = (rows[0] && rows[0].fmt) || en;
    const sum = sumNa
      ? '<tr class="sum"><td>' +
        esc(sumNa) +
        '</td>' +
        tate
          .map(function (v, i) {
            return hiNoTd(hibi[a + i - 1], f0(v));
          })
          .join('') +
        '<td>' +
        f0(zen) +
        '</td></tr>'
      : null;
    return (
      '<div class="hiyoko">' +
      K.hyou(ths, trs, sum).replace('<table>', '<table style="width:' + zenHaba + 'px">' + cols) +
      '</div>'
    );
  }

  // ★★名前の 列の 幅を 中身から 出す★★（★伸ばすのは ここだけ★）
  //   全角は 1文字 ≒ 字の 大きさ、半角は その 半分強。左右の 余白 23px を 足す。
  //   ★実測（2026-09-25・11px）★「山田 太郎」= 78px ／「東海林 けんいちろう」= 125px
  function naHabaOf(namae, ji) {
    let w = 0;
    (namae || []).forEach(function (na) {
      let x = 0;
      String(na === null || na === undefined ? '' : na)
        .split('')
        .forEach(function (c) {
          x += c.charCodeAt(0) < 0x2e80 ? ji * 0.55 : ji;
        });
      w = Math.max(w, x);
    });
    return Math.min(Math.max(78, Math.ceil(w) + 23), 170);
  }

  // ★A4横の 板から 表に 使える 幅★（.dk-kami の 左右の 余白 30px×2）
  const ITA_YOKO = 1123 - 60;
  const KEI_HABA = 78;

  // ★日ごとの 列の 幅＝一番 日数の 多い 側（16日）で 決める★
  //   ⇒ 前半も 後半も ★同じ 幅★ に なる
  function hiHabaOf(k, naHaba) {
    const last = hibiOf(k).length;
    const ooi = Math.max(Math.ceil(last / 2), last - Math.ceil(last / 2));
    return Math.floor((ITA_YOKO - naHaba - KEI_HABA) / ooi);
  }

  // ★前半／後半の 切り目と 見出し★（月の 日数で 自動）
  function hanbun(k) {
    const hibi = hibiOf(k);
    const last = hibi.length;
    const naka = Math.ceil(last / 2);
    return [
      { a: 1, b: naka, na: '前半（' + md(hibi[0]) + ' 〜 ' + md(hibi[naka - 1]) + '）' },
      {
        a: naka + 1,
        b: last,
        na: '後半（' + md(hibi[naka]) + ' 〜 ' + md(hibi[last - 1]) + '）',
      },
    ];
  }

  function jikanFmt(v) {
    return n(v) ? km(v) : '<span class="z">—</span>';
  }

  // ── ⑧給料表・日ごと（全員）A4横 ───────────────
  //   ★金額の 紙と 時間の 紙を 分ける★＝4つの 表を 1枚に 入れると
  //   ★人数が 3人しか 入らない★（実測）ので 2枚に 割る。
  function kyuryoHi(k, d) {
    const hito = d.hito || [];
    const han = hanbun(k);
    let taba = [];
    for (let i = 0; i < hito.length; i += K.HITO_1MAI) taba.push(hito.slice(i, i + K.HITO_1MAI));
    if (!taba.length) taba = [[]];

    const mai = [];
    // ★金額の 紙 ＋ 時間の 紙★＝1組で 2枚
    const zenMai = taba.length * 2;
    taba.forEach(function (t, mi) {
      // ★給料 合計は 払う回ごとの 額（明細の 差引支給）を 足す★ 2026-10-23 件G
      //   日の 欄は 日ごとに 丸めて 出す＝足すと ±1円 ずれ得る ⇒ ずれる 人が 居れば 注記を 出す
      const sm = t.reduce(function (s, p) {
        if (Array.isArray(p.kikan) && p.kikan.length) return s + kikanKei(p);
        return (
          s +
          (p.hi || []).reduce(function (x, y) {
            return x + n(y);
          }, 0)
        );
      }, 0);
      const jk = t.reduce(function (s, p) {
        return (
          s +
          (p.hiJikan || []).reduce(function (x, y) {
            return x + n(y);
          }, 0)
        );
      }, 0);
      const mj = taba.length > 1 ? '　（' + (mi + 1) + ' / ' + taba.length + '組）' : '';

      // ★幅は この 組の 名前で 決める★（日の 列は 全部 同じ・名前だけ 伸びる）
      const naHaba = naHabaOf(
        t.map(function (p) {
          return p.name;
        }),
        11
      );
      const haba = {
        na: naHaba,
        hi: hiHabaOf(k, naHaba),
        kei: KEI_HABA,
        ita: ITA_YOKO,
      };

      function kumu(dai, ba, fmt, mn) {
        return (
          K.atama(k, '給料表（日ごと・全員）', ym(k) + '　' + dai + mj) +
          '<div class="big">' +
          K.box(dai === '金額' ? '給料合計' : '時間合計', dai === '金額' ? en(sm) : km(jk)) +
          K.box('人数', String(t.length)) +
          K.box('日数', String(hibiOf(k).length), true) +
          '</div>' +
          han
            .map(function (h) {
              return (
                '<h2>' +
                dai +
                '　' +
                h.na +
                '</h2>' +
                hiYoko(
                  k,
                  h.a,
                  h.b,
                  t.map(function (p) {
                    return { name: p.name, v: ba(p), fmt: fmt };
                  }),
                  '従業員',
                  '合計',
                  haba
                )
              );
            })
            .join('') +
          // ★出すのは 何枚目かだけ★＝金額と 時間で 必ず 2枚に なるので
          //   「抜けていないか」が 分からないと 困る（覚書きは 1つも 出さない）
          K.ashi(k, '', '', '', mn, zenMai)
        );
      }

      mai.push({
        el: K.ita(
          'yoko',
          kumu(
            '金額',
            function (p) {
              return p.hi;
            },
            en,
            mi * 2 + 1
          )
        ),
        muki: 'yoko',
      });
      mai.push({
        el: K.ita(
          'yoko',
          kumu(
            '時間',
            function (p) {
              return p.hiJikan;
            },
            jikanFmt,
            mi * 2 + 2
          )
        ),
        muki: 'yoko',
      });
    });
    return mai;
  }

  // ── ⑨給料表・個別（A4横）──────────────────
  //   1人なので 金額と 時間を ★行★ に 並べられる（日付は 上）
  function kyuryoKojin(k, d) {
    const p = d.hito || {};
    // ★期間の 名前は 画面が 出した 物を 優先★
    // ★名前の 配列が 来たら 空でも それ★（毎日 払いは 払う回の 表を 出さない）
    const ki = Array.isArray(d.namae) ? d.namae : K.kikan(k.year, k.month, k.settings);
    // ★払う回ごとの 額は 明細の 差引支給と 同じ 丸め★ 2026-10-23 件G
    const kk = (p.kikan || []).slice(0, ki.length).map(maru);
    while (kk.length < ki.length) kk.push(0);
    // ★合計は 全部の 額から★（丸めた 回の 額を 足す）
    const zen = kikanKei(p);
    const han = hanbun(k);
    // ★個別は 左の 列が「金額／時間」の 2語だけ★＝名前の 長さでは 決まらない
    const naKo = naHabaOf(['金額', '時間'], 11);
    const habaKo = { na: naKo, hi: hiHabaOf(k, naKo), kei: KEI_HABA, ita: ITA_YOKO };
    const h =
      K.atama(k, '給料表（個別）', ym(k) + '　' + esc(p.name || '')) +
      '<div class="big">' +
      K.box('差引支給額の合計', en(zen)) +
      K.box('時間', km(p.jikan), true) +
      '</div>' +
      // ★A4横は 幅が 在るので 3列だけだと 右が 丸ごと 空く★＝半分に 収める
      (ki.length ? '<h2>払う回ごと</h2><div class="hanbun">' : '<div style="display:none">') +
      K.hyou(
        ['<th>期間</th>', '<th>金額</th>', '<th>時間</th>'],
        ki.map(function (na, i) {
          const hj = n((p.kikanJikan || [])[i]);
          return (
            '<tr><td>' +
            esc(na) +
            '</td><td>' +
            en(kk[i]) +
            '</td><td>' +
            (hj ? km(hj) : '<span class="z">—</span>') +
            '</td></tr>'
          );
        }),
        '<tr class="sum"><td>合計</td><td>' + en(zen) + '</td><td>' + km(p.jikan) + '</td></tr>'
      ) +
      '</div>' +
      han
        .map(function (x) {
          return (
            '<h2>日ごと　' +
            x.na +
            '</h2>' +
            hiYoko(
              k,
              x.a,
              x.b,
              [
                { name: '金額', v: p.hi, fmt: en },
                { name: '時間', v: p.hiJikan, fmt: jikanFmt },
              ],
              '',
              null,
              habaKo
            )
          );
        })
        .join('') +
      K.ashi(k, '給料表（個別）', ym(k) + '　' + (p.name || ''));
    return [{ el: K.ita('yoko', h), muki: 'yoko' }];
  }

  const api = {
    getsuji: getsuji,
    uriageTsuki: uriageTsuki,
    uriageNen: uriageNen,
    soukouTsuki: soukouTsuki,
    uriageTate: uriageTate,
    soukouNen: soukouNen,
    kyuryoTsuki: kyuryoTsuki,
    kyuryoNen: kyuryoNen,
    kyuryoHi: kyuryoHi,
    kyuryoKojin: kyuryoKojin,
  };
  if (typeof global !== 'undefined') global.KamiHyou = api;
  /* eslint-disable no-undef */
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
