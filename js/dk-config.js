// ============================================================
// js/dk-config.js
// ★★Supabase 接続先の「単一の真実源」(2026-07-31)★★
//
//   ダイコメが繋ぐ倉庫(Supabaseプロジェクト)と、自分自身の公開URLを、このファイル1箇所だけで持つ。
//   他のどのファイルにも接続先を書かない。書いたら tests/unit/dk-config-single-source.test.js が赤になる。
//
//   ▼なぜ1箇所か
//     ダイコメを Exally 系(Kyually/代行請求)から独立させる = 別 Supabase プロジェクトへ引っ越す。
//     接続先が散らばっていると、1箇所でも直し忘れた瞬間「一部の画面だけ旧倉庫を読む」という
//     一番たちの悪い壊れ方をする(見た目は動くのにデータが合わない)。ここだけ直せば全部移る。
//
//   ▼引っ越し手順(このファイルでやること)
//     新しい Supabase プロジェクトの URL と anonキー を SB_URL / ANON_KEY に入れ替えるだけ。
//     ※ anonキーは「公開してよい鍵」(RLS とサーバ側関数で守る設計)。秘密鍵ではない。
//     ※ APP_BASE はダイコメ自身の公開URL。会社URL(?c=...)やQRの組み立てに使う。
//
//   ▼オフライン安全性
//     このファイルは通信しない。ただの定数。読めなくても業務(メーター/距離/課金)には一切影響しない。
//     消費側は DKConfig が無ければ「オフライン扱い」に落ちるだけ(業務は絶対に止めない)。
// ============================================================
(function (global) {
  'use strict';

  // ▼★自分がどちら側か の名札 (2026-08-28)★ -------------------------------
  //   ★'test' か 'prod' の どちらかだけ★。ここ以外に 書かない。
  //   ★帯（テスト環境の表示）は この名札★だけ★で 決まります★:
  //     ・ホスト名 / 倉庫のID / repo名は ★見ません★
  //       （配り先は 引っ越しで変わる。★本番かテストかは 接続先1本で 決まる★）
  //     ・★repo名の -test を 環境の証拠にしない★（名前は 中身の証明に ならない）
  //     ・★名札が 無い・知らない値なら 帯を 出さない（迷ったら 出さない）★
  //       ＝★本番に「テスト環境」と 出る という 一番 高い事故だけは 構造上 起こさない★
  //   ★この行は repo ごとに 値が違う＝同期でコピーしてはいけない★
  //     テストrepo(Daikou-app-test) → 'test' ／ 本番repo(Daikou-app) → 'prod'
  //   見張り: tests/unit/env-badge.test.js（git の remote から 素性を取って 機械で 縛る）
  const ENV = 'test';

  // ▼倉庫(Supabaseプロジェクト) --------------------------------------------
  //   ★このrepoはテスト用。テストDB(DB-test)を見る★
  //   ★本番(Daikou-app)の倉庫を絶対にここに書かないこと。テストが業務データを壊す★
  //   ★独立時はこの2つを新プロジェクトの値に差し替える★
  const SB_URL = 'https://khawdrnvssdenumbiwfg.supabase.co';
  const ANON_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtoYXdkcm52c3NkZW51bWJpd2ZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODUwMTQ2NzEsImV4cCI6MjEwMDU5MDY3MX0.VoI2cLXCiZp48qOJEDXL1thxKnIHJ5t1Cl6iVsfYHFY';

  // ▼ダイコメ自身の公開URL(末尾スラッシュなし) -------------------------------
  //   会社URL = APP_BASE + '/?c=' + url_token。本番ドメイン確定時はここを差し替える。
  //
  //   ★★ここはrepoごとに値が違う。同期でコピーしてはいけない唯一の場所★★
  //     テストrepo(Daikou-app-test) → daikou-app-test / daikome-jimusho-test
  //     本番repo (Daikou-app)      → daikou-app      / daikome-jimusho
  //   間違えると★本番の事務所が出したQRを読んだ従業員が全員テスト版で走り出す★。
  //   画面はいつもどおり動くので誰も気づかない。だから tests/unit/dk-config-app-base-host.test.js
  //   が git の remote(＝同期でコピーされない所)から素性を取って機械で縛っている。
  const APP_BASE = 'https://daikou-app-test.vercel.app'; // メーター(ドライバーが使う)
  const OFFICE_BASE = 'https://daikome-jimusho-test.vercel.app'; // 事務所(社長が使う)
  // ★代行請求書アプリ(ダイコメの製品)の住所 (2026-08-09)★
  //   ★repo ごとに違う★: 本番repo=本番の請求書 / テストrepo=テストの請求書。
  //   ここに置く理由: 前は dashboard.html に ★古い住所(Exallyのテスト用として作った所)★ が
  //   直書きされていて、
  //   ★本番repo も テストrepo も 同じ「本番の請求書」へ飛んでいた★（司さん 2026-08-09 指摘）。
  //   しかも名前に -test と入っているのに中身は本番＝一番危ない見た目だった。
  const SEIKYU_BASE = 'https://daikou-seikyu-test.vercel.app';

  // ▼★本番の事務所の入口（帯の「本番を開く」だけに 使う）★ 2026-08-28
  //   ★両repoで 同じ値★（＝本番の住所そのもの）。テスト線でしか 使われません
  //   （本番は 帯が 出ないので 押す所も 出ません）。
  //   ここに置く理由 … ★帯の中に ホスト名を 直に 書かない為★
  //   （帯は 名札だけで 判定する。住所は「戻り先」であって 判定材料では ない）
  const PROD_OFFICE_BASE = 'https://daikome-jimusho.vercel.app';

  const api = {
    ENV: ENV,
    SB_URL: SB_URL,
    ANON_KEY: ANON_KEY,
    REST_BASE: SB_URL + '/rest/v1',
    FN_BASE: SB_URL + '/functions/v1',
    APP_BASE: APP_BASE,
    OFFICE_BASE: OFFICE_BASE,
    SEIKYU_BASE: SEIKYU_BASE,
    PROD_OFFICE_BASE: PROD_OFFICE_BASE,

    // Edge Function の URL を名前から組み立てる: fn('dk-issue-license')
    fn: function (name) {
      return SB_URL + '/functions/v1/' + name;
    },
    // REST(PostgREST) の URL を組み立てる: rest('dk_companies?select=*')
    rest: function (pathAndQuery) {
      return SB_URL + '/rest/v1/' + String(pathAndQuery || '').replace(/^\/+/, '');
    },
    // anonキーを載せた共通ヘッダ。userToken があればそのユーザーとして呼ぶ(RLS が効く)。
    headers: function (userToken) {
      return {
        apikey: ANON_KEY,
        Authorization: 'Bearer ' + (userToken || ANON_KEY),
        'Content-Type': 'application/json',
      };
    },
  };

  if (global) global.DKConfig = api;
  /* eslint-disable no-undef */
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
  /* eslint-enable no-undef */
})(typeof window !== 'undefined' ? window : globalThis);

// ★★ERRSTR 2026-12-04★★ 客の 画面に 英語の 誤り文（e.message・倉庫の j.message）を そのまま 出さない
//   定め＝memory daikome_errstr_sadame_2026-12-04.md v4。値の 行（上の IIFE）とは 別の 塊（repo ごとに 違う 行に 触らない）
//   dkErrJi(e, kotoba[, ban])：①知っている 符号→その 字 ②日本語の 部品（英語の 語が 2つ 続かない）→その まま
//   ③通信→電波の 字 ④それ以外→kotoba（その場の 次の手）。③④の 生の 字は console.warn だけ
(function (g) {
  if (!g) return;
  const KITEI = 'うまくいきませんでした。少し待ってもう一度押してください';
  const DENPA = 'つながりませんでした。電波を確かめて、もう一度押してください';
  const DKERR_JI = {
    dk_company_off: 'この会社は今止まっています。保存できません（管理者に連絡してください）',
    not_owner: 'この会社の持ち主でないため、できませんでした',
    no_company: 'この会社が見つかりませんでした。ログインし直してください',
    // ★ERRSTR2 12-06★ 倉庫の 数の 範囲超え（numeric(6,4) の 歩合 100 以上・integer の 約21億 超え）＝押し直しても 直らない
    //   測り＝memory daikome_errstr2_sadame_2026-12-06.md v2（saveErr・empErrJi の 2道で 届くのは これだけ）
    22003: '入れた数が 入れられる範囲を超えています。数を確かめて入れ直してください',
  };
  const W = /(?:^|\s)[A-Za-z][A-Za-z0-9._-]*[A-Za-z0-9]?\s+[A-Za-z][A-Za-z0-9._-]*/;
  const JP = /[\u3040-\u30ff\u3400-\u9fff]/;
  const NET = /Failed to fetch|NetworkError|fetch failed|Load failed|timeout|ERR_INTERNET/i;
  function buhin(e) {
    const out = [];
    function add(v) {
      if (typeof v !== 'string' || !v) return;
      const kata = v.split(' / ');
      for (let i = 0; i < kata.length; i++) if (kata[i]) out.push(kata[i]);
    }
    if (typeof e === 'string') add(e);
    else if (e && typeof e === 'object') {
      add(e.message);
      add(e.details);
      add(e.hint);
      add(e.code);
      add(e.reason);
    }
    return out;
  }
  function dkErrJi(e, kotoba, ban) {
    const k = typeof kotoba === 'string' && kotoba ? kotoba : KITEI;
    let b;
    try {
      b = buhin(e);
    } catch (_) {
      b = [];
    }
    let i;
    for (i = 0; i < b.length; i++)
      if (Object.prototype.hasOwnProperty.call(DKERR_JI, b[i])) return DKERR_JI[b[i]];
    for (i = 0; i < b.length; i++) if (JP.test(b[i]) && !W.test(b[i])) return b[i];
    let ami = false;
    for (i = 0; i < b.length; i++) if (NET.test(b[i])) ami = true;
    try {
      // eslint-disable-next-line no-console -- 生の 字は console だけ（定め §2）
      if (typeof console !== 'undefined' && console.warn)
        // eslint-disable-next-line no-console -- 同上
        console.warn('[dk]', ban != null ? ban : (e && e.status) || '', b.join(' / ') || e);
    } catch (_) {
      /* 出せなくても 字は 返す */
    }
    return ami ? DENPA : k;
  }
  g.dkErrJi = dkErrJi;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null);
