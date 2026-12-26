// ★売上表（uriage.html）の 画面の 表を 見る 道具★ 2026-12-27 J8a
//   前は PDF の 紙（.kami-mise-waku）が 画面に 在った。今は 紙と 同じ 数の 表（#kamiMado .g-hi）と［PDF］の 釦。
//   ★止まったか は 印の 数で なく 箱の 中身で 見る★＝数字 0・棒 0・釦が 押せない（印の 名が 変わっても 偽の 緑に ならない）
const HYOU = '#kamiMado table.g-hi';

// 今の 箱の 中身
function hako(page) {
  return page.evaluate(() => {
    const m = document.getElementById('kamiMado');
    return {
      ji: m.textContent,
      suuji: (m.textContent.match(/\d/g) || []).length,
      bou: m.querySelectorAll('.g-bou i').length,
      hyou: m.querySelectorAll('table').length,
      osenai: document.getElementById('kamiPdf').disabled,
      msg: document.getElementById('kamiMsg').textContent,
    };
  });
}
async function tomatta(expect, page, na) {
  const h = await hako(page);
  expect(
    { suuji: h.suuji, bou: h.bou, hyou: h.hyou, osenai: h.osenai },
    na || '★止まって いない★'
  ).toEqual({ suuji: 0, bou: 0, hyou: 0, osenai: true });
  return h;
}
// 表が 出て いる（数字・棒 or 表・釦が 押せる）
async function deta(expect, page, na) {
  await expect(page.locator(HYOU), na || '★開いても 表が 出ない★').toBeVisible({ timeout: 15000 });
  await expect(page.locator('#kamiPdf'), '★PDF の 釦が 押せない★').toBeEnabled();
}
// ［PDF］を 押して、渡った 紙の 字を 返す（本物は 作らない）
async function kamiNoJi(page) {
  await page.evaluate(() => {
    window.__kami = null;
    const moto = window.KamiPdf.dasu;
    window.KamiPdf.dasu = function (itas, na) {
      window.KamiPdf.dasu = moto;
      window.__kami = {
        na: na,
        ji: []
          .concat(itas)
          .map((x) => x.el.textContent)
          .join(''),
      };
      return Promise.resolve({ mai: 1, size: 1, missing: [] });
    };
  });
  await page.locator('#kamiPdf').click();
  await page.waitForFunction(() => window.__kami);
  return page.evaluate(() => window.__kami);
}

module.exports = { HYOU, hako, tomatta, deta, kamiNoJi };
