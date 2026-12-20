// ============================================================
// data-registry.js (2026-05-13 新規)
// ★設計変更宣言: 全データファイルの metadata を一元管理
//   どのファイルがどこに必要か (worker / main) を宣言的に記述
//
// 構造:
//   PREFECTURES_47: 全国 47 県リスト (ROADS_DL と同一順序)
//   DATA_REGISTRY:
//     .global  全国共通 (18 件 + backbone + DEM = 20 件)
//     .perPref 都道府県別 (7 種 × 47 = 329 件)
//
// 用途:
//   mm-data-pipeline.js が DATA_REGISTRY を参照して順次ロード
//   target='worker' なら postMessage(msgType, data)
//   target='main'   なら window[globalKey] に格納 (main 側で findNearest 等)
// ============================================================

// J4a（2026-12-21）RUN6：包みの 関数に 名を 付け、DataRegistry.__src＝その 字（端末の RUN の 部品）
(function RegistryF(global) {
  'use strict';

  const PREFECTURES_47 = [
    'hokkaido',
    'aomori',
    'iwate',
    'miyagi',
    'akita',
    'yamagata',
    'fukushima',
    'ibaraki',
    'tochigi',
    'gunma',
    'saitama',
    'chiba',
    'tokyo',
    'kanagawa',
    'niigata',
    'toyama',
    'ishikawa',
    'fukui',
    'yamanashi',
    'nagano',
    'gifu',
    'shizuoka',
    'aichi',
    'mie',
    'shiga',
    'kyoto',
    'osaka',
    'hyogo',
    'nara',
    'wakayama',
    'tottori',
    'shimane',
    'okayama',
    'hiroshima',
    'yamaguchi',
    'tokushima',
    'kagawa',
    'ehime',
    'kochi',
    'fukuoka',
    'saga',
    'nagasaki',
    'kumamoto',
    'oita',
    'miyazaki',
    'kagoshima',
    'okinawa',
  ];

  function _prefUpper(pref) {
    return pref.toUpperCase().replace(/-/g, '_');
  }

  const DATA_REGISTRY = {
    // ─── 全国共通データ (起動時 1 回ロード) ───
    global: [
      // MM 精度向上 (worker 接続・5 件)
      {
        url: '/data/coarse-jp.js',
        globalKey: 'COARSE_JP',
        target: 'worker',
        msgType: 'loadCoarse',
      },
      {
        url: '/data/pref-borders-jp.js',
        globalKey: 'PREF_BORDERS_JP',
        target: 'worker',
        msgType: 'loadPrefBorders',
      },
      {
        url: '/data/highways-jp.js',
        globalKey: 'HIGHWAYS_JP',
        target: 'worker',
        msgType: 'loadHighways',
      },
      {
        url: '/data/coastline-jp.js',
        globalKey: 'COASTLINE_JP',
        target: 'worker',
        msgType: 'loadCoastline',
      },
      {
        url: '/data/railways-jp.js',
        globalKey: 'RAILWAYS_JP',
        target: 'worker',
        msgType: 'loadRailways',
      },

      // 業務 UX + 災害対応 (main 接続・9 件)
      // ★設計変更宣言 (2026-05-13): waterways/peaks/hiking-trails/misc は
      //   ダイコメ機能上絶対使わないため registry から除外。
      //   data/ ファイル自体は残置 (他プロジェクト利用)・ロードのみ停止。
      { url: '/data/shelters-jp.js', globalKey: 'SHELTERS_JP', target: 'main' },
      { url: '/data/emergency-medical-jp.js', globalKey: 'EMERGENCY_MEDICAL_JP', target: 'main' },
      { url: '/data/stations-jp.js', globalKey: 'STATIONS_JP', target: 'main' },
      { url: '/data/airports-jp.js', globalKey: 'AIRPORTS_JP', target: 'main' },
      { url: '/data/ports-jp.js', globalKey: 'PORTS_JP', target: 'main' },
      { url: '/data/night-clinics-jp.js', globalKey: 'NIGHT_CLINICS_JP', target: 'main' },
      { url: '/data/michinoeki-jp.js', globalKey: 'MICHINOEKI_JP', target: 'main' },
      { url: '/data/faults-jp.js', globalKey: 'FAULTS_JP', target: 'main' },
      { url: '/data/hazard-cliff-jp.js', globalKey: 'HAZARD_CLIFF_JP', target: 'main' },

      // 任意 (worker 接続)
      {
        url: '/data/road-graph-backbone-jp.js',
        globalKey: 'ROAD_GRAPH_BACKBONE_JP',
        target: 'worker',
        msgType: 'loadBackbone',
        optional: true,
      },
      {
        url: '/data/dem-jp.js',
        globalKey: 'DEM_JP',
        target: 'worker',
        msgType: 'loadDem',
        optional: true,
      },
    ],

    // ─── 都道府県別データ (起動時に全 47 県ロード) ───
    perPref: [
      // 主データ (worker 接続・必須)
      {
        kind: 'roads',
        template: '/data/roads-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ROADS_' + _prefUpper(pref);
        },
        target: 'worker',
        msgType: 'loadRoads',
        // ★ pois / conditionalRestrictions は roadsData の field なので
        //   pipeline 側で分割して送信する (handler='loadRoadsBundle')
        handler: 'loadRoadsBundle',
      },

      // 補助データ (main 接続)
      {
        kind: 'tunnels',
        template: '/data/tunnels-{pref}.js',
        globalKeyFn: function (pref) {
          return 'TUNNELS_' + _prefUpper(pref);
        },
        target: 'main',
      },
      {
        kind: 'bridges',
        template: '/data/bridges-{pref}.js',
        globalKeyFn: function (pref) {
          return 'BRIDGES_' + _prefUpper(pref);
        },
        target: 'main',
      },

      // attrs / flood / jizen / yobo (main 接続・任意・無くても稼働)
      {
        kind: 'road-attrs',
        template: '/data/road-attrs-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ROAD_ATTRS_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
      },
      {
        kind: 'road-flood',
        template: '/data/road-flood-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ROAD_FLOOD_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
      },
      {
        kind: 'road-jizen',
        template: '/data/road-jizen-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ROAD_JIZEN_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
      },
      {
        kind: 'road-yobo',
        template: '/data/road-yobo-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ROAD_YOBO_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
      },

      // ★設計変更宣言 (2026-05-15・経由地点 + 住所表示機能・47 県分割対応):
      //   旧: addresses-fine-jp.js (全国一括 24.6 MB) を SW precache + script defer で起動時 load
      //   新: addresses-fine-{pref}.js (47 県分割 1 県あたり 0.4 MB 平均) を perPref 動的ロード。
      //       roads/bridges/tunnels と同じパイプラインで現在地の県のみロードする。
      //   target='main': window.ADDRESSES_FINE_{PREF} として main thread にロード
      //                (Meter.getNearestAddress が同期参照)
      //   optional=true: ロード失敗 (404 / ネット異常) で業務継続性を維持
      //                (絶対ルール: 住所取得失敗で代行開始/確定を絶対に止めない)
      {
        kind: 'addresses-fine',
        template: '/data/addresses-fine-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ADDRESSES_FINE_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
      },
      // ★設計変更宣言 (2026-05-23・住所① 案 C 高精度版・町丁字 polygon 配線):
      //   NII Geoshape 国勢調査町丁・字等境界 2020 (CC BY 4.0) を・適応簡略化 + quantize 後
      //   47 県別 bundle で配信。business.js (PIP + 4 段 fallback) で・住所判定の・主経路に。
      //   target='main': window.TOWN_POLYGONS_{PREF} として main thread に load
      //   optional=true: load 失敗 (= 404 / ネット異常) → 既存 fine 最近傍 fallback で・業務継続
      //   出典: 『国勢調査町丁・字等別境界データセット』(CODH 作成) + 令和2年国勢調査町丁・字等別境界データ (e-Stat)
      {
        kind: 'town-polygons',
        template: '/data/town-polygons-{pref}.js',
        globalKeyFn: function (pref) {
          return 'TOWN_POLYGONS_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
      },
      // ★住所の 点（2026-12-17・町名の 精度 v4）★ 国土地理院の 住居表示住所＋国交省の 街区・地番＋ABR の 筆の 代表点。
      //   business.js _pointFix が 境で 決めた 町を 家の 並びで 直す（郷桜井→長沢 の 直し）。
      //   今は 愛媛（今治市）だけ＝prefs で 県を 絞る（404 を 46本 出さない）。無い・壊れた＝今の 作りの まま。
      //   出典: 国土地理院「住居表示住所」・国土交通省「位置参照情報」・デジタル庁「アドレス・ベース・レジストリ」（CC BY 4.0）
      {
        kind: 'address-points',
        template: '/data/address-points-{pref}.js',
        globalKeyFn: function (pref) {
          return 'ADDRESS_POINTS_' + _prefUpper(pref);
        },
        target: 'main',
        optional: true,
        prefs: ['ehime'],
      },
    ],
  };

  // ヘルパ: 47 県のエントリ展開
  function expandPerPref(perPrefDef) {
    // prefs を 持つ 種は その 県だけ（住所の 点＝今は 愛媛だけ）
    const prefs = Array.isArray(perPrefDef.prefs) ? perPrefDef.prefs : PREFECTURES_47;
    return prefs.map(function (pref) {
      return {
        url: perPrefDef.template.replace('{pref}', pref),
        globalKey: perPrefDef.globalKeyFn(pref),
        target: perPrefDef.target,
        msgType: perPrefDef.msgType,
        handler: perPrefDef.handler,
        kind: perPrefDef.kind,
        optional: perPrefDef.optional,
        pref: pref,
      };
    });
  }

  // ★設計変更宣言 (2026-05-13・warmup 永続マーカー versioning):
  //   localStorage 'daikome_warmup_v1' のバージョン管理に使用。
  //   データ構造変更 (registry 改修・新規県/補助種追加) 時に bump すると
  //   既存マーカー invalidate → 全クライアントで再 warmup 起動。
  // ★設計変更宣言 (2026-05-15): perPref に addresses-fine 追加で VERSION bump。
  //   既存 warmup マーカーを invalidate して全クライアントで新 perPref エントリを取得させる。
  // ★設計変更宣言 (2026-05-23・X4 方式E・IDB parse cache + 即時+背景遅延 + priority load 導入):
  //   data-loader.js が IDB structured clone で parse 結果を保存・mm-data-pipeline.js が
  //   即時 (= 全国共通のみ) + 背景遅延 (= 47県 roads/aux) + priority load (= 現在地県) の
  //   3 段階 ロードに変更。バージョン bump で既存 IDB parse cache + localStorage warmup
  //   marker を全 invalidate → 新フローで clean start。
  // ★2026-10-24 町の 境の 形を v 2（共有の 境の 線・隙間 無し・全国の 欠け 0）へ 作り直した＝bump★
  //   bump しないと 端末の IDB に 溜まった 前の 形（隙間が あり「西条市 付近」に なる）を 使い 続ける（対立役 止5）
  //   代わりに 全県の データを 1回 読み直す
  const VERSION = '2026-10-24-t2';

  global.DataRegistry = {
    PREFECTURES_47: PREFECTURES_47,
    DATA_REGISTRY: DATA_REGISTRY,
    expandPerPref: expandPerPref,
    VERSION: VERSION,
  };
  global.DataRegistry.__src = RegistryF.toString();
})(
  typeof window !== 'undefined'
    ? window
    : typeof self !== 'undefined'
      ? self
      : typeof globalThis !== 'undefined'
        ? globalThis
        : this
);
