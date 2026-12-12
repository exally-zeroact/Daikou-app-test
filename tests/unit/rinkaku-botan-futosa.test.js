// ============================================================
// ★［履歴］［業務終了］の 枠は 2px（細くて 見えにくい・2026-12-12 コンサル）★
//   前＝1.5px（縦・横とも）。今＝2px。縦と横で 同じ太さ
// ============================================================
const fs = require('fs');
const path = require('path');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');

function borderOf(sel) {
  const re = new RegExp(sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}', 'g');
  const out = [];
  let m;
  while ((m = re.exec(HTML))) {
    const b = m[1].match(/border:\s*([\d.]+)px solid/);
    if (b) out.push(Number(b[1]));
  }
  return out;
}

describe('★枠の ボタンの 太さ★', () => {
  for (const sel of [
    '.btn-history',
    '.btn-business-end',
    '.btn-history-landscape-idle',
    '.btn-business-end-landscape-idle',
  ]) {
    it(`${sel} の 枠は 2px 以上`, () => {
      const w = borderOf(sel);
      expect(w.length, `★${sel} に 枠の 決まりが 無い★`).toBeGreaterThan(0);
      for (const v of w) expect(v).toBeGreaterThanOrEqual(2);
    });
  }
});
