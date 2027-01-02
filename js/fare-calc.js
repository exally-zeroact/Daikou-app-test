// ============================================================
// js/fare-calc.js
// ★★料金の 計算 だけ★★ 2026-08-31
//
//   ★なぜ 分けたか（司さん「②やれ」）★
//     事務所の 料金表画面に ★「1km いくら・10km いくら」の 見本★を 付けたい。
//     でも
//       ・お金の 計算を 画面に ★書き写すのは 禁止★
//         （2か所に なると ★片方だけ 直って 金額が ずれます★）
//       ・メーターの js/meter.js を ★事務所に 出すのも 禁止★
//         （2026-08-02 の 事故＝事務所から メーターの 中身が 丸見えだった。
//           tests/unit/office-allow-list.test.js が 機械で 止めています）
//     ⇒ ★料金の 計算だけを ここへ 出しました★。メーターも 事務所も ★ここ 1か所★を 呼びます。
//
//   ★★式も 定数も 1文字も 変えていません★★
//     js/meter.js の calcFare / _calcAutoSurchargeMultiplier を
//     ★そのまま 持ってきて、外から 渡す物の 名前だけ 変えました★:
//       fareConfig          → config
//       _activeVehicleId    → vehicleId
//       _activeSurchargeIds → surchargeIds
//       state.wait_sec      → waitSec
//       new Date()          → now（呼ぶ側が 渡す）
//     ★段の 順番（距離→手動割増→自動割増→待ち→下限上限→丸め）も そのまま★（車種の 段だけ 2027-01-02 に 消した）
//
//   ★★距離(distance_m)には 1mmも 触っていません★★
//     ここは ★距離を 受け取って 円を 返すだけ★です。
//
//   ★確かめ方★ tests/unit/fare-calc-onaji.test.js
//     ★変える前の meter.js を 先に 複製★し（scratchpad/moto/meter-MOTO-2026-08-31.js）、
//     ★同じ入力で 1円でも ずれたら 赤★に します。
// ============================================================
const FareCalc = (() => {
  'use strict';

  // autoSurcharges 自動判定: 該当する全 auto rule の rate 積
  // ★★自動割増は 日本時間で 判じる★★ 2026-10-08（司さん「揃えろ（ただしおれらのような夜から始まって日を跨ぐことも考慮しろ」）
  //   前は 端末の 時計（getHours / getDay / getMonth）＝日本の 外の 端末では 現地の 時刻で 割増が 掛かった
  //   ・深夜（night）… その 瞬間の 日本時間の 時
  //   ・土日（weekend）・冬（winter）… ★業務を 始めた 日（日本時間）★＝給料・売上と 同じ 日の 切り方
  //     （金曜の 夜に 始めて 土曜 1時に 走っても 金曜の 業務＝土日の 割増は 掛からない／日曜の 夜に 始めて 月曜 1時は 日曜）
  //     業務の 始めが 渡されない 時（料金表の 見本 など）は その 瞬間の 日本時間の 日
  const JST_MS = 9 * 3600 * 1000;
  function _nihon(d) {
    // 日本時間の 時・曜日・月・日（getUTC* で 読む＝端末の 時間帯に 依らない）
    const j = new Date(d.getTime() + JST_MS);
    return {
      h: j.getUTCHours(),
      dow: j.getUTCDay(),
      m: j.getUTCMonth() + 1,
      d: j.getUTCDate(),
      y: j.getUTCFullYear(),
    };
  }
  // ★期間に 入るか★ 2026-10-08（司さん「冬だけやなかろがGWとかもあるし、そこは自由にカスタムできるようにしとけや」）
  //   'MM-DD'＝毎年（年を 跨いで よい：12-28〜01-04）／'YYYY-MM-DD'＝その 年 だけ（GW は 年で 変わる）
  //   形が 違う・揃って いない 物は 当てない（料金を 勝手に 上げない）
  const MMDD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const YMD = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  function kikanNiHairu(p, from, to) {
    const pad = (v) => String(v).padStart(2, '0');
    const mmdd = pad(p.m) + '-' + pad(p.d);
    if (MMDD.test(from) && MMDD.test(to))
      return from <= to ? mmdd >= from && mmdd <= to : mmdd >= from || mmdd <= to;
    if (YMD.test(from) && YMD.test(to)) {
      const ymd = p.y + '-' + mmdd;
      return ymd >= from && ymd <= to;
    }
    return false;
  }
  // ★その 時に 深夜・土日・冬の どれが 当たるか（判じは ここ 1か所）★ 2026-10-08
  //   設定画面の「現在 適用中」・見本の 倍率も これを 呼ぶ（前は 画面に 端末の 時計の 判じが 3か所 写って いた）
  function tekiyou(config, now, gyomuHajime) {
    const out = { night: false, weekend: false, winter: false, kikan: [] };
    const a = (config && config.autoSurcharges) || null;
    if (!a) return out;
    const ima = _nihon(now);
    // ★土日・冬を 決める 日は 会社が 選ぶ★ 2026-10-08（司さん「デフォルトはそれでええけど会社で決めさせろや」）
    //   hiNoKijun：'hajime'＝業務を 始めた 日（既定）／'hashitta'＝走った 時の 日（日本時間）
    const hd = a.hiNoKijun !== 'hashitta' && gyomuHajime != null ? new Date(gyomuHajime) : null;
    const hajime = hd && isFinite(hd.getTime()) ? _nihon(hd) : ima;
    // night: 時刻範囲 (wraparound 対応)
    if (a.night && a.night.enabled) {
      const h = ima.h;
      const f = a.night.from,
        t = a.night.to;
      out.night = f <= t ? h >= f && h < t : h >= f || h < t;
    }
    // weekend: 土日固定
    if (a.weekend && a.weekend.enabled) {
      const dow = hajime.dow;
      out.weekend = dow === 0 || dow === 6;
    }
    // winter: 月日範囲 (年跨ぎ対応・MM-DD 文字列)
    if (a.winter && a.winter.enabled) {
      const mmdd = String(hajime.m).padStart(2, '0') + '-' + String(hajime.d).padStart(2, '0');
      const f = a.winter.from || '12-15';
      const t = a.winter.to || '03-15';
      out.winter = f <= t ? mmdd >= f && mmdd <= t : mmdd >= f || mmdd <= t;
    }
    // 期間の 割増（会社が 好きなだけ 足す・日は 冬と 同じ 決め方）
    if (Array.isArray(a.kikan)) {
      a.kikan.forEach((k) => {
        // ★倍率が 1 より 小さい・数で ない 物は 当てない★（0 で 0円・0.5 で 半額 に しない・対立役）
        if (k && typeof k.rate === 'number' && k.rate >= 1 && kikanNiHairu(hajime, k.from, k.to))
          out.kikan.push(k);
      });
    }
    return out;
  }
  // ★★同じ 時に 割増が 2つ 以上 当たった 時の 掛け方は 会社が 選ぶ★★ 2026-10-08（司さん「ユーザーが自由にカスタムできるようにしろや」）
  //   kasanari：'kakeru'＝掛け合わせる（既定・前からの 計算）／'ookii'＝大きい 方 だけ／'tasu'＝足し合わせる（1+0.1+0.5）
  //   深夜・土日・冬・期間の 全部に 効く（手で 押す 割増は 別＝前の まま 掛ける）
  function kakeRitsu(rates, kasanari) {
    if (!rates.length) return 1.0;
    if (kasanari === 'ookii') return Math.max.apply(null, rates);
    if (kasanari === 'tasu')
      return rates.reduce(function (s, r) {
        return s + (r - 1);
      }, 1);
    return rates.reduce(function (s, r) {
      return s * r;
    }, 1);
  }
  // 掛けてよい 倍率＝0より 大きい 数だけ（0・負・読めない 値は 掛けない＝運賃を 0円や 負に しない）。1未満は 割引として 効く
  function baiOk(r) {
    return typeof r === 'number' && isFinite(r) && r > 0;
  }
  // 手で 押す 割増の 合計。計算と 画面の「×」は 必ず ここ 1か所。
  //   ★押した 順に 掛ける・同じ id は 最初の 1件★（順を 変えると 小数の 誤差で 丸めが 10円 動く 組が 在る）
  function tedeBai(config, ids) {
    let mul = 1.0;
    if (!config || !Array.isArray(config.surcharges)) return mul;
    for (const id of ids) {
      const s = config.surcharges.find((x) => x && x.id === id);
      if (s && baiOk(s.rate)) mul *= s.rate;
    }
    return mul;
  }
  function _autoMul(config, now, gyomuHajime) {
    if (!config.autoSurcharges) return 1.0;
    const a = config.autoSurcharges;
    const tk = tekiyou(config, now, gyomuHajime);
    const rates = [];
    if (tk.night && baiOk(a.night.rate)) rates.push(a.night.rate);
    if (tk.weekend && baiOk(a.weekend.rate)) rates.push(a.weekend.rate);
    if (tk.winter && baiOk(a.winter.rate)) rates.push(a.winter.rate);
    tk.kikan.forEach((k) => rates.push(k.rate));
    return kakeRitsu(rates, a.kasanari);
  }
  // ★期間の 形の 確かめ（画面も これを 呼ぶ＝写しを 作らない）★：'' なら よい・字が 在れば 直す 所
  function kikanNoKatachi(k) {
    const nm = '期間「' + ((k && k.name) || '') + '」';
    if (!k) return nm + 'が空です';
    const mm = MMDD.test(k.from) && MMDD.test(k.to);
    const ym = YMD.test(k.from) && YMD.test(k.to);
    if (!mm && !ym)
      return nm + 'の日付は、始めと終わりを同じ形で入れてください（4/29 か 2027/4/29）';
    if (ym && k.from > k.to) return nm + 'の終わりが始めより前です';
    if (mm) {
      // ★年を 跨いで 半年を 超える 毎年の 期間＝始めと 終わりを 逆に 入れた 形（05-05〜04-29 は 360日）★
      //   年を 跨がない 期間（04-01〜10-31 など）は 長さを 問わない（司さん「自由にカスタム」・対立役）
      const hi = (s) => Date.UTC(2001, Number(s.slice(0, 2)) - 1, Number(s.slice(3, 5)));
      let nichi = (hi(k.to) - hi(k.from)) / 86400000 + 1;
      const matagu = nichi <= 0;
      if (matagu) nichi += 365;
      if (matagu && nichi > 183)
        return (
          nm + 'が' + nichi + '日間になります。始めと終わりが逆になっていないか確かめてください'
        );
    }
    if (!(typeof k.rate === 'number' && k.rate >= 1)) return nm + 'の倍率は1以上にしてください';
    return '';
  }
  // ★冬の 日付の 確かめ（保存と「1つ前に 戻す」が 呼ぶ・受けるのは 設定 まるごと）★：'' なら よい
  //   「12/15」は 字の 比べで 黙って 1/1〜3/15 だけに 掛かる ⇒ 直さずに 止める（打った 字は 変えない）。
  //   倍率は 見ない。長さの 上限も 無い（10-01〜04-30 も 冬）。逆さは 7月1日が 入るかで 見分ける。
  function fuyuNoKatachi(config) {
    const w = config && config.autoSurcharges && config.autoSurcharges.winter;
    if (!w || !w.enabled) return '';
    if (!MMDD.test(w.from) || !MMDD.test(w.to)) return '冬の日付は、12/15 のように入れてください';
    if (kikanNiHairu({ m: 7, d: 1 }, w.from, w.to))
      return '冬の日付に夏が入っています。始めと終わりが逆になっていないか確かめてください';
    return '';
  }

  // 保存して よい 倍率か。返り＝'' か 直す 所の 字（入に していない 深夜・土日・冬は 見ない）
  function bairituNoKatachi(config) {
    const te = (config && config.surcharges) || [];
    for (const s of te)
      if (!s || !baiOk(s.rate))
        return '運転手が押して付ける割増の倍率は、0より大きい数で入れてください';
    const a = (config && config.autoSurcharges) || {};
    const iri = [
      ['深夜', a.night],
      ['土日', a.weekend],
      ['冬', a.winter],
    ].filter((x) => x[1] && x[1].enabled);
    for (const x of iri)
      if (!baiOk(x[1].rate)) return x[0] + 'の倍率は、0より大きい数で入れてください';
    // 足し合わせは 割引が 重なると 0円以下に なり得る（0.5 と 0.5）
    const sita = iri.map((x) => x[1].rate).filter((r) => r < 1);
    if (a.kasanari === 'tasu' && kakeRitsu(sita, 'tasu') < 0.01)
      return '深夜・土日・冬の 割引が 重なると 料金が 0円に なります。倍率を 上げてください。';
    return '';
  }
  // 料金表を 保存・「1つ前に戻す」する 前の 確かめ
  function hyouNoKatachi(config) {
    return fuyuNoKatachi(config) || bairituNoKatachi(config);
  }

  function keisan(distanceM, config, vehicleId, surchargeIds, waitSec, now, gyomuHajime) {
    let fare = 0;

    // Step 1: 距離料金
    // ★「段階を 使う」を 外したら 段階を 使わない★（10-11 司さん「外したら 外すやろが」）
    //   前は 印を 見ずに 段階で 計算していた（設定画面の 見本は 印を 見ていた＝見本と メーターが 食い違う）
    if (config.tiersEnabled !== false && Array.isArray(config.tiers) && config.tiers.length > 0) {
      // 新形式: tiers 配列 走査
      if (distanceM <= config.base_distance_m) {
        fare = config.base_fare;
      } else {
        fare = config.base_fare;
        for (const tier of config.tiers) {
          if (!tier || typeof tier.from_m !== 'number') continue;
          if (distanceM <= tier.from_m) continue;
          const tierEnd =
            tier.to_m === null || tier.to_m === undefined
              ? distanceM
              : Math.min(distanceM, tier.to_m);
          const tierDist = tierEnd - tier.from_m;
          if (tierDist <= 0) continue;
          const ad = tier.add_distance_m > 0 ? tier.add_distance_m : 1;
          const af = tier.add_fare || 0;
          const steps = Math.ceil(tierDist / ad);
          fare += steps * af;
          if (tier.to_m === null || tier.to_m === undefined) break;
          if (distanceM <= tier.to_m) break;
        }
      }
    } else {
      // 旧形式 fallback: base + add 単純計算
      if (distanceM <= config.base_distance_m) {
        fare = config.base_fare;
      } else {
        const extra = distanceM - config.base_distance_m;
        const steps = Math.ceil(extra / config.add_distance_m);
        fare = config.base_fare + steps * config.add_fare;
      }
    }

    // Step 2 は 無い：車種の 倍率・加算は 2027-01-02 に 消した（vehicleId は 受けるだけで 読まない＝呼び手の 並びの 為に 残す）

    // Step 3: 手動 surcharges 乗算
    fare *= tedeBai(config, surchargeIds);

    // Step 4: autoSurcharges 自動判定 (現在時刻ベース)
    fare *= _autoMul(config, now, gyomuHajime);

    // Step 5: wait 料金加算
    if (config.wait && config.wait.enabled) {
      const waitMin = (waitSec || 0) / 60;
      const free = typeof config.wait.freeMins === 'number' ? config.wait.freeMins : 5;
      const rate = typeof config.wait.ratePerMin === 'number' ? config.wait.ratePerMin : 100;
      const billable = Math.max(0, waitMin - free);
      fare += billable * rate;
    }

    // Step 6: min/max clamp
    if (typeof config.minFare === 'number' && config.minFare > 0 && fare < config.minFare) {
      fare = config.minFare;
    }
    if (typeof config.maxFare === 'number' && config.maxFare > 0 && fare > config.maxFare) {
      fare = config.maxFare;
    }

    // Step 7: 丸め
    const unit = typeof config.rounding === 'number' && config.rounding > 0 ? config.rounding : 1;
    if (unit > 1) fare = Math.round(fare / unit) * unit;
    else fare = Math.round(fare);

    return fare;
  }

  // ★★料金表の 説明文を「入れた数字」で 組み立てる★★ 2026-09-03（司さん）
  //   ★司さんの言葉★「説明の1000mまでの解釈が違うやろが メーターのコード確認しろ」
  //
  //   ★何が 嘘だったか★
  //     事務所の 画面に 「例）最初 1,300円 で 1,000m まで…」と ★決め打ちで 書いてあった★。
  //     999 と 入れても 「1,000m まで」と 出る＝★入れた数字と 違う事を 言っていた★。
  //
  //   ★ここで 書く 理由★
  //     ★お金の 決まりは 上の keisan が 正★。説明も ★同じファイルで 作る★＝
  //     ★2か所に 書かない★（片方だけ 直って 食い違う のを 防ぐ）。
  //
  //   ★「ちょうど」の 事★
  //     keisan は `distanceM <= base_distance_m` ＝ ★入れた距離 ちょうども 基本料金★。
  //     ここが 司さんの 言う「解釈」。★説明にも そう 書く★。
  function _kuv(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  // 1回目は「から」を 超えて すぐ、その後 刻みごとに 上がる（keisan の 歩数と 同じ）
  function _agaruBun(kara, kizami, agaru) {
    const en = '＋' + _kuv(agaru) + '円';
    return _kuv(kara) + 'mを超えると' + en + '、その後' + _kuv(kizami) + 'mごとに' + en;
  }
  function setsumeiBun(config) {
    const c = config || {};
    const kyori = Number(c.base_distance_m) || 0;
    const kingaku = Number(c.base_fare) || 0;
    const kizami = Number(c.add_distance_m) || 0;
    const agaru = Number(c.add_fare) || 0;
    let s = _kuv(kyori) + 'mまで' + _kuv(kingaku) + '円';
    // keisan と 同じ 見分け：段が 在り 切って いなければ 段だけで 上がる（基本の「上がる料金」は 使わない）
    if (c.tiersEnabled !== false && Array.isArray(c.tiers) && c.tiers.length > 0) {
      let mae = kyori;
      const dan = [];
      for (const t of c.tiers) {
        const owari = !t || t.to_m == null ? null : Number(t.to_m);
        // 段が 重なる・逆の 時は 文に できない＝基本だけ 書く（違う 事を 書かない）
        if (!t || !(t.from_m >= mae) || (owari !== null && !(owari > t.from_m))) return s;
        dan.push(
          _agaruBun(t.from_m, t.add_distance_m, t.add_fare) +
            (owari === null ? '' : '（' + _kuv(owari) + 'mまで）')
        );
        if (owari === null) break;
        mae = owari;
      }
      return s + '。' + dan.join('。');
    }
    if (kizami > 0 && agaru > 0) s += '。' + _agaruBun(kyori, kizami, agaru);
    return s;
  }

  // ★料金の表の「ここまで」の額★（事務所の表2つとメーターの表＝3つとも これ。自分で 計算しない）
  //   1mm 手前の 額＝小数の 刻み（333.3m ごと 等）で 割り算の 端数が 1段 上に こぼれない
  function madeNoGaku(m, config, vehicleId, surchargeIds, waitSec, now, gyomuHajime) {
    return keisan(m - 0.001, config, vehicleId, surchargeIds, waitSec, now, gyomuHajime);
  }

  // ★料金の表の 行の 距離★＝額が 上がる 境目（段が 効く 時は 段ごとの 刻み）。行は HYOU_GYOU まで
  //   切れた 時は 表が そこで 終わる だけ（max の 行も 足さない）
  const HYOU_GYOU = 2000;
  function hyouNoTen(config, max) {
    const base = typeof config.base_distance_m === 'number' ? config.base_distance_m : 1000;
    if (!(base <= max)) return [base];
    const ten = new Set([base]);
    let kireta = false;
    // kara から ad ごと（base より 先・owari まで）。★回りは 数で 止める★（小さすぎる 刻みでも 終わる）
    function narabu(kara, ad, owari) {
      const k0 = Math.max(0, Math.floor((base - kara) / ad));
      for (let i = 0; i <= HYOU_GYOU + 1; i++) {
        const d = kara + (k0 + i) * ad;
        if (!(d <= owari)) return;
        if (d > base) ten.add(d);
      }
      kireta = true;
    }
    // 段が 効くか＝keisan と 同じ 式
    if (config.tiersEnabled !== false && Array.isArray(config.tiers) && config.tiers.length > 0) {
      for (const t of config.tiers) {
        if (!t || typeof t.from_m !== 'number') continue;
        const owari = t.to_m === null || t.to_m === undefined ? max : Math.min(t.to_m, max);
        narabu(t.from_m, t.add_distance_m > 0 ? t.add_distance_m : 1, owari);
        if (owari > base) ten.add(owari);
      }
    } else {
      narabu(base, config.add_distance_m > 0 ? config.add_distance_m : 420, max);
    }
    const li = Array.from(ten).sort(function (a, b) {
      return a - b;
    });
    if (kireta || li.length >= HYOU_GYOU) return li.slice(0, HYOU_GYOU);
    if (li[li.length - 1] < max) li.push(max);
    return li;
  }

  return {
    keisan,
    madeNoGaku,
    hyouNoTen,
    setsumeiBun,
    _autoMul,
    tekiyou,
    kikanNiHairu,
    fuyuNoKatachi,
    bairituNoKatachi,
    hyouNoKatachi,
    tedeBai,
    kikanNoKatachi,
    kakeRitsu,
  };
})();

// Node（試験）から 使う時。browser / Worker では module が 無いので 何も しません。
/* eslint-disable no-undef */
if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
  module.exports = FareCalc;
}
/* eslint-enable no-undef */
