'use strict';
// ★外の 住所を ファイルごとに 拾う★ 2026-12-27（okurisaki-yurushi.test.js の 本体）
//   (ア) http/https/ws/wss の 行き先（空・${} も「(kara)」等として 拾う＝見えない物を 通さない）
//   (イ) http の 無い 住所の 形（字の 中の「xxx.app」・. から 始まる 欠片も＝入れ物の 名前や 結合を 拾う）
//   ・注記は 外す（js は @babel/parser の 字句・html は <!-- -->）。読めない 塊は 生の 字の まま 見る（飛ばさない）
//   ・html の <style> の 中は (ア) だけ（CSS の class 名を 住所と 数えない）
//   ・★式は 照合の たびに 新しく 作る★（g 付きの 式を 使い回すと lastIndex が 残り、頭の 住所を 黙って 落とす）
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { parse } = require('@babel/parser');

const ROOT = path.resolve(__dirname, '..', '..');
const OWARI =
  'app|com|io|dev|net|org|jp|co|cloud|run|page|goog|sh|me|ai|xyz|info|site|online|tech|link|biz|gg|live|test|invalid|us|eu|uk|cn|tv|cc|ly|st|store|pro|in|to|de|fr';
const kata = () =>
  new RegExp('(?:[a-z0-9_-]*\\.)+(?:' + OWARI + ')(?![a-z0-9_-]|\\.[a-z0-9]|\\()', 'gi');
const url = () => /(?:https?|wss?):(?:\\?\/){2}([^\s"'`<>\\/?#),;]*)/gi;

// git に 入っている 物 全部（客に 届くのは git に 在る 物だけ）
function gitZenbu() {
  return execFileSync('git', ['ls-files', '-z'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean)
    .sort();
}

// 住所を 見る 物（data は 地図の 数字・index-src と kyuryo-src は 配る 1枚と バイト一致の 門が 在る）
function files() {
  return gitZenbu().filter(
    (f) => /\.(js|mjs|cjs|ts|html)$/.test(f) && !/^(data|index-src|kyuryo-src)\//.test(f)
  );
}

function yomu(f) {
  return fs.readFileSync(path.join(ROOT, f), 'utf8');
}

// 字・テンプレート・正規表現だけを 残す
function moji(code, f, yomenai) {
  let a;
  try {
    a = parse(code, {
      sourceType: 'unambiguous',
      tokens: true,
      errorRecovery: true,
      allowReturnOutsideFunction: true,
      allowAwaitOutsideFunction: true,
      plugins: f.endsWith('.ts') ? ['typescript'] : [],
    });
  } catch (_) {
    if (yomenai) yomenai.push(f);
    return code;
  }
  return a.tokens
    .filter((t) => {
      if (t.type === 'CommentLine' || t.type === 'CommentBlock') return false;
      const l = t.type.label || '';
      return /^(string|template|regexp)$/.test(l) || /^(`|\.\.\.`|}\.\.\.)/.test(l);
    })
    .map((t) => code.slice(t.start, t.end))
    .join('\n');
}

// 1本の 中の 住所（重なり無し・並べ済み）
function hirou(f, naka, yomenai) {
  if (!url().test(naka) && !kata().test(naka)) return [];
  let z;
  let katachiNoBasho;
  if (f.endsWith('.html')) {
    z = naka
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi, (m, a, b) =>
        [
          a,
          b.trim() && !/type=["']application\/(ld\+)?json/.test(a) ? moji(b, f, yomenai) : b,
        ].join('\n')
      );
    katachiNoBasho = z.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  } else {
    z = moji(naka, f, yomenai);
    katachiNoBasho = z;
  }
  const h = new Set();
  for (const m of z.matchAll(url())) {
    h.add(
      m[1]
        .toLowerCase()
        .replace(/^[^@]*@/, '')
        .replace(/:\d+$/, '') || '(kara)'
    );
  }
  for (const m of katachiNoBasho.matchAll(kata())) h.add(m[0].toLowerCase());
  return [...h].sort();
}

// 名簿（住所 → { riyuu, file:[…] }）と 実物（ファイル → [住所…]）の 違い
function kurabe(jitsubutsu, meibo) {
  const a = new Set();
  for (const f of Object.keys(jitsubutsu)) for (const h of jitsubutsu[f]) a.add(f + ' → ' + h);
  const b = new Set();
  for (const h of Object.keys(meibo)) for (const f of meibo[h].file) b.add(f + ' → ' + h);
  return {
    shiranai: [...a].filter((x) => !b.has(x)).sort(),
    mouNai: [...b].filter((x) => !a.has(x)).sort(),
  };
}

module.exports = { ROOT, gitZenbu, files, yomu, hirou, kurabe };
