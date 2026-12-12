// ============================================================
// ★白い字の オレンジ・緑の ボタンは 読める濃さ（4.5:1 以上）★（2026-12-12 コンサル）
//   前＝#ff9500 に白 2.20:1・#34c759 に白 2.22:1（WCAG AA の 4.5 に 届かない）
//   今＝オレンジ #c93400（Apple の 読みやすい systemOrange）・緑 #15803d
//   状態の札（GPS/OBD の チップ・点）と 字の色は この件の 外
// ============================================================
const fs = require('fs');
const path = require('path');

const HTML = fs.readFileSync(path.resolve(__dirname, '..', '..', 'index.html'), 'utf8');

function lum(hex) {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
}
const hiWhite = (hex) => 1.05 / (lum(hex) + 0.05);

function cssBg(sel) {
  const re = new RegExp(sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}');
  const m = HTML.match(re);
  expect(m, `★${sel} の 決まりが 無い★`).not.toBeNull();
  const b = m[1].match(/background:\s*(#[0-9a-f]{6})/i);
  expect(b, `★${sel} に 背景色が 無い★`).not.toBeNull();
  return b[1];
}
function idBg(id) {
  const i = HTML.indexOf(`id="${id}"`);
  expect(i, `★${id} が 無い★`).toBeGreaterThan(-1);
  const b = HTML.slice(i, i + 400).match(/background:\s*(#[0-9a-f]{6})/i);
  expect(b, `★${id} に 背景色が 無い★`).not.toBeNull();
  return b[1];
}

describe('★白い字の ボタンの 濃さ★', () => {
  it('計算の 答え合わせ（前の色は 足りない・今の色は 足りる）', () => {
    expect(hiWhite('#ff9500')).toBeLessThan(2.3);
    expect(hiWhite('#34c759')).toBeLessThan(2.3);
    expect(hiWhite('#c93400')).toBeGreaterThanOrEqual(4.5);
    expect(hiWhite('#15803d')).toBeGreaterThanOrEqual(4.5);
  });
  for (const sel of ['.btn-extra', '.btn-confirm', '.te-add', '.modal-custom-btn']) {
    it(`${sel} は 4.5:1 以上`, () => {
      expect(hiWhite(cssBg(sel))).toBeGreaterThanOrEqual(4.5);
    });
  }
  for (const id of ['btnObdConnect', 'licActivateBtn', 'btnVehCalibrate']) {
    it(`#${id} は 4.5:1 以上`, () => {
      expect(hiWhite(idBg(id))).toBeGreaterThanOrEqual(4.5);
    });
  }
  // ★2026-12-13 コンサル 2回目★ 赤（キャンセル）・青（請求書・代行開始・業務開始）の ボタンも 同じ画面に 在った
  for (const sel of ['.btn-cancel-trip', '.btn-invoice', '.btn-main', '.btn-main-idle-portrait']) {
    it(`${sel} は 4.5:1 以上`, () => {
      expect(hiWhite(cssBg(sel))).toBeGreaterThanOrEqual(4.5);
    });
  }
  // 白地に 色の 字の ボタン・字（枠の ボタン・窓の［キャンセル］・任意入力）
  for (const sel of [
    '.btn-history',
    '.btn-business-end',
    '.btn-history-landscape-idle',
    '.btn-business-end-landscape-idle',
    '.modal-cancel',
    '.modal-custom span',
  ]) {
    it(`${sel} の 字は 白地で 4.5:1 以上`, () => {
      // 同じ 名の 決まりは 何か所にも 在る（横画面・隠す 決まり）＝全部 見る
      const re = new RegExp(sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}', 'g');
      const cols = [...HTML.matchAll(re)]
        .map((m) => m[1].match(/(?:^|[^-])color:\s*(#[0-9a-f]{6})/i))
        .filter(Boolean)
        .map((m) => m[1]);
      expect(cols.length, `★${sel} に 字の色が 無い★`).toBeGreaterThan(0);
      for (const c of cols) expect(hiWhite(c), `${sel} ${c}`).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('オレンジの 字（#ff9500）は 色の 見本の 一覧の 外に 残っていない', () => {
    const left = HTML.split('\n').filter((s) => /#ff9500/i.test(s) && !/^\s*'#FF9500',$/.test(s));
    expect(left).toEqual([]);
  });
  // ★2026-12-13 コンサル 3回目★ 灰色の 説明の 字（今日の車・はじめの設定の 手順・窓の「登録がありません」）
  it('灰色の 説明の 字は #6e6e73（白・クリーム・薄灰の 地で 4.5 以上）', () => {
    expect(HTML).not.toMatch(/#8c8c8c/i);
    expect(HTML).toContain('color: #6e6e73">今日の車');
    expect(HTML).not.toMatch(/class="modal-item" style="justify-content:center;color:#8e8e93"/);
    expect(hiWhite('#6e6e73')).toBeGreaterThanOrEqual(4.5);
  });
  it('較正中の 帯と 業務開始の OBD接続済 ボタンも 読める色', () => {
    expect(HTML).toContain("ban.style.background = '#c93400'");
    expect(HTML).toContain("bizObd.style.background = '#15803d'");
    expect(HTML).not.toMatch(/background:#ff9500;color:#fff/);
  });
});
