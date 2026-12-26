'use strict';
// ============================================================
// ★★知らない 送り先を 増やさない★★ 2026-12-27
//   前の 見張りは「使わないと 決めた 1社の 名前」だけを 探していました＝★ほかの 知らない 送り先は 素通り★。
//   ⇒ ★許した 住所を「ファイル＋住所」の 組で 名簿（tests/okurisaki-meibo.json）に 書き、それ以外は 全部 赤★
//
//   ★赤に なったら★
//     「知らない 送り先」… 要らない 住所なら 消す。要るなら 名簿に ★手で★ 足す（住所ごとに 理由）
//     「もう 無い」   … 名簿から その 組を 消す
//     ★自動で 書き足す 道は わざと 作っていません★（黙って 許す 道に なる）
//   ★名簿は 線ごと★（本番と テスト線で 向き先が 違う）＝住所が 増減する 件を 本番へ 運ぶ 時は 本番の 名簿も 同じ commit で 直す
//
//   ★わざと壊して 赤に なった 記録（2026-12-27）★
//     js/dk-config.js の 頭に 知らない //host を 1行 足す → ★①が 赤★（戻して 緑）
//     下の「わざと 壊すと 赤に なる」が 同じ 事を 毎回 やる（頭と 末尾・大きい物と 小さい物・画面）
const fs = require('fs');
const path = require('path');
const { ROOT, gitZenbu, files, yomu, hirou, kurabe } = require('../helpers/okurisaki-hirou.js');
const MEIBO = require('../okurisaki-meibo.json');

const JIKAN = 60000;
let _z = null;
function zenbu() {
  if (_z) return _z;
  const fs_ = files();
  const yomenai = [];
  const kumi = {};
  for (const f of fs_) {
    const h = hirou(f, yomu(f), yomenai);
    if (h.length) kumi[f] = h;
  }
  _z = { fs_, kumi, yomenai };
  return _z;
}

// 画面の 手元の script src（? # は 外す）
function temotoSrc(f, naka) {
  return [
    ...naka
      .replace(/<!--[\s\S]*?-->/g, '')
      .matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi),
  ]
    .map((m) => m[1])
    .filter((u) => !/^([a-z]+:)?\/\//i.test(u))
    .map((u) => u.split(/[?#]/)[0])
    .map((u) => (u.startsWith('/') ? u.slice(1) : path.posix.join(path.posix.dirname(f), u)));
}
// sw.js が 先に 貯める js
function swJs(naka) {
  return [...naka.replace(/^\s*\/\/.*$/gm, '').matchAll(/['"]\/([A-Za-z0-9_./-]+\.js)['"]/g)].map(
    (m) => m[1]
  );
}
// .github の 仕事が 名指しで 走らせる js
function ciJs(aru) {
  const WF = path.join(ROOT, '.github', 'workflows');
  const s = new Set();
  for (const y of fs.readdirSync(WF)) {
    const t = fs.readFileSync(path.join(WF, y), 'utf8');
    for (const m of t.match(/[A-Za-z0-9_./-]+\.(js|mjs|cjs)\b/g) || []) {
      const r = m.replace(/^\.\//, '');
      if (aru.has(r)) s.add(r);
    }
  }
  return [...s];
}

describe('★知らない 送り先を 増やさない★', () => {
  it(
    '★★① 名簿に 無い 送り先が 1つも 無い／名簿に 残った 古い 組も 無い★★',
    () => {
      expect(
        kurabe(zenbu().kumi, MEIBO),
        '★送り先が 名簿と 違います★（shiranai＝消すか 理由を 書いて 名簿へ／mouNai＝名簿から 消す）'
      ).toEqual({ shiranai: [], mouNai: [] });
    },
    JIKAN
  );

  it(
    '★② 見た 数の 下限（0本を 見て 緑に しない）★',
    () => {
      const { fs_, kumi } = zenbu();
      expect(fs_.length).toBeGreaterThan(600);
      expect(Object.values(kumi).flat().length).toBeGreaterThan(150);
      const ci = ciJs(new Set(fs_));
      expect(ci.length, '★CI が 走らせる js を 見つけられていません★').toBeGreaterThan(10);
    },
    JIKAN
  );

  it('★③ 住所ごとに 理由が 書いてある・同じ ファイルを 2回 書いていない★', () => {
    const warui = Object.entries(MEIBO)
      .filter(
        ([, v]) =>
          String(v.riyuu || '').trim().length < 10 ||
          !v.file.length ||
          new Set(v.file).size !== v.file.length
      )
      .map(([h]) => h);
    expect(warui).toEqual([]);
  });

  it('★★④ 画面が 読む 手元の js が 全部 git に 在る（消した 部品を 読み続けない）★★', () => {
    const zen = new Set(gitZenbu());
    const src = files()
      .filter((f) => f.endsWith('.html'))
      .flatMap((f) => temotoSrc(f, yomu(f)).map((s) => [f, s]));
    expect(src.length).toBeGreaterThan(100);
    expect(src.filter(([, s]) => !zen.has(s)).map((x) => x.join(' → '))).toEqual([]);
  });

  it('★★⑤ sw.js が 先に 貯める js が 全部 git に 在る★★', () => {
    const zen = new Set(gitZenbu());
    const js = swJs(yomu('sw.js'));
    expect(js.length).toBeGreaterThan(50);
    expect(js.filter((x) => !zen.has(x))).toEqual([]);
  });

  it('★⑥ 上げ先が 無いのに「送ります」と 聞かない（同意の 帯を 出さない）★', () => {
    expect(/function _showBanner\(\)[\s\S]{0,600}?return;/.test(yomu('index.html'))).toBe(true);
  });
});

// ★★わざと 壊す★★ 実物の 写し（メモリの 中）に 1行 足して、①と 同じ 比べで 赤に なる事を 見る
//   住所は ここで 組み立てる（この ファイル自身が 名簿に 載らないように）
describe('★わざと 壊すと 赤に なる★', () => {
  const T = '.';
  const S = '/' + '/';
  const NISE = 'zzz-kowasu' + T + 'app';
  const KATACHI = {
    'js の https': [`fetch('https:${S}${NISE}/a');`, NISE],
    'http 無しの 入れ物の 名前': [`var b = { bucket: '${NISE}' };`, NISE],
    '結合（+）': [`var c = 'https:${S}' + P + '${T}zzz-kowasu${T}app';`, `${T}zzz-kowasu${T}app`],
    '結合（テンプレート）': [
      'var d = `https:' + S + '${P}' + T + 'zzz-kowasu' + T + 'app`;',
      `${T}zzz-kowasu${T}app`,
    ],
    '//host だけ': [`var e = '${S}${NISE}/x.js';`, NISE],
  };
  const miru = (f, naka) => kurabe({ ...zenbu().kumi, [f]: hirou(f, naka) }, MEIBO).shiranai;
  // 大きい（既に 住所が 在る）物・小さい物・CI が 走らせる物の、頭と 末尾
  for (const f of ['js/dk-config.js', 'js/uriage-uchiwake.js', 'tests/real-trace-compare.js']) {
    for (const [na, [gyou, matsu]] of Object.entries(KATACHI)) {
      it(
        `${f} に ${na}`,
        () => {
          const moto = yomu(f);
          expect(miru(f, gyou + '\n' + moto), '頭').toContain(f + ' → ' + matsu);
          expect(miru(f, moto + '\n' + gyou), '末尾').toContain(f + ' → ' + matsu);
        },
        JIKAN
      );
    }
  }
  const HTML = {
    '外の script src': `<script src="https:${S}${NISE}/a.js"></script>`,
    '//host の script src': `<script src="${S}${NISE}/a.js"></script>`,
    '直書きの リンク': `<a href="https:${S}${NISE}">x</a>`,
    'script の 中': `<script>navigator.sendBeacon('https:${S}${NISE}/t.json');</script>`,
    'style の 中の http': `<style>a{background:url(https:${S}${NISE}/a.png)}</style>`,
  };
  for (const [na, gyou] of Object.entries(HTML)) {
    it(
      `index.html に ${na}`,
      () => {
        const s = yomu('index.html');
        const i = s.indexOf('</head>');
        expect(i).toBeGreaterThan(0);
        expect(miru('index.html', s.slice(0, i) + gyou + s.slice(i))).toEqual([
          'index.html → ' + NISE,
        ]);
      },
      JIKAN
    );
  }
  it('構文の 壊れた js も 飛ばさない', () => {
    const f = 'js/dk-config.js';
    expect(miru(f, yomu(f) + `\n}}} ((( '${NISE}'`)).toContain(f + ' → ' + NISE);
  });
  it('注記の 中だけの 住所は 数えない', () => {
    const f = 'js/dk-config.js';
    expect(miru(f, `// https:${S}${NISE}\n/* ${NISE} */\n` + yomu(f))).toEqual([]);
  });
  it('消えた 組も 赤に なる', () => {
    const k = { ...zenbu().kumi };
    delete k['js/dk-config.js'];
    expect(kurabe(k, MEIBO).mouNai.length).toBeGreaterThan(0);
  });
  it('無い js を 画面・sw が 指すと 分かる', () => {
    expect(temotoSrc('index.html', '<script defer src="js/zzz-nai.js?v=1"></script>')).toEqual([
      'js/zzz-nai.js',
    ]);
    expect(swJs(yomu('sw.js') + "\n  '/js/zzz-nai.js',")).toContain('js/zzz-nai.js');
    expect(gitZenbu()).not.toContain('js/zzz-nai.js');
  });
});
