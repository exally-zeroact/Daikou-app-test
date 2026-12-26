// 学習データの 削除（設定の 見えない 節・index-src/3920.js）：
//   消せていないのに「削除しました」と 出さない。0件と 出すのは 箱が 無い 時だけ。
//   画面に 届く index.html から 2つの 関数を そのまま 切り出して 動かす（写しは 作らない）。
'use strict';

const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');

function kiridasu(atama) {
  const i = html.indexOf(atama);
  if (i < 0 || html.indexOf(atama, i + 1) >= 0) throw new Error('1か所でない: ' + atama);
  let fukasa = 0;
  for (let p = html.indexOf('{', i); p < html.length; p++) {
    if (html[p] === '{') fukasa++;
    else if (html[p] === '}' && --fukasa === 0) return html.slice(i, p + 1);
  }
  throw new Error('閉じて いない: ' + atama);
}
const KESU = kiridasu('function _trainingClearIndexedDB()');
const OSU = kiridasu('window._st_deleteTrainingData = function ()');

// 端末の 箱の 代わり。katachi＝aku-error / aku-throw / hako-nashi / tx-error / tx-abort / clear-throw / ok
function hako(katachi, kensu) {
  const db = {
    tojita: 0,
    close() {
      this.tojita++;
    },
    objectStoreNames: { contains: () => katachi !== 'hako-nashi' },
    transaction() {
      const tx = { error: null };
      const cnt = {};
      tx.objectStore = () => ({
        count: () => cnt,
        clear() {
          if (katachi === 'clear-throw') throw new Error('clear');
        },
      });
      setTimeout(() => {
        cnt.result = kensu;
        if (cnt.onsuccess) cnt.onsuccess();
        if (katachi === 'tx-error') {
          tx.error = new Error('tx');
          if (tx.onerror) tx.onerror();
        } else if (katachi === 'tx-abort') {
          if (tx.onabort) tx.onabort();
        } else if (tx.oncomplete) tx.oncomplete();
      }, 0);
      return tx;
    },
  };
  return {
    db,
    open() {
      if (katachi === 'aku-throw') throw new Error('open');
      const req = { error: null };
      setTimeout(() => {
        if (katachi === 'aku-error') {
          req.error = new Error('open');
          req.onerror();
        } else req.onsuccess({ target: { result: db } });
      }, 0);
      return req;
    },
  };
}

// 返事が 来ない まま 止まるのも 失敗として 見る
const matsu = (p) =>
  Promise.race([p, new Promise((r) => setTimeout(() => r('返事が 来ない'), 300))]);
const kesu = (idb) =>
  matsu(new Function('indexedDB', KESU + '\nreturn _trainingClearIndexedDB();')(idb));

const DAME = ['aku-error', 'aku-throw', 'tx-error', 'tx-abort', 'clear-throw'];

describe('学習データを 消す 所', () => {
  it('箱の 仕組みが 無い・箱が 無い＝0件', async () => {
    expect(await kesu(undefined)).toBe(0);
    expect(await kesu(hako('hako-nashi', 7))).toBe(0);
  });
  it('7件 在れば 7件', async () => {
    const h = hako('ok', 7);
    expect(await kesu(h)).toBe(7);
    expect(h.db.tojita).toBe(1);
  });
  it.each(DAME)('★%s＝0件に せず 失敗で 返す★', async (k) => {
    await expect(kesu(hako(k, 7))).rejects.toBeInstanceOf(Error);
  });
});

async function osu(katachi, kensu) {
  const el = { _st_trainingDeleteBtn: { disabled: false }, _st_trainingDeleteStatus: {} };
  const shirase = [];
  const kieta = [];
  const window = { dkErrJi: (_e, ji) => ji };
  new Function(
    'window',
    'document',
    'indexedDB',
    'confirm',
    '_showToast',
    'localStorage',
    KESU + '\n' + OSU + ';'
  )(
    window,
    { getElementById: (id) => el[id] },
    hako(katachi, kensu),
    () => true,
    (ji) => shirase.push(ji),
    { removeItem: (k) => kieta.push(k) }
  );
  window._st_deleteTrainingData();
  await new Promise((r) => setTimeout(r, 30));
  return {
    ji: el._st_trainingDeleteStatus.textContent,
    osenai: el._st_trainingDeleteBtn.disabled,
    shirase,
    kieta,
  };
}

describe('学習データの 削除ボタン', () => {
  it('消せた 時は 件数を 出し 最後に送った日の 控えも 消す', async () => {
    expect(await osu('ok', 7)).toEqual({
      ji: '学習データ 7 件を削除しました',
      osenai: false,
      shirase: ['学習データを削除しました'],
      kieta: ['daikome_training_last_upload'],
    });
  });
  it.each(DAME)('★%s＝失敗の 字が 出て「削除しました」は 出ない★', async (k) => {
    expect(await osu(k, 7)).toEqual({
      ji: '削除エラー: 削除できませんでした。もう一度押してください',
      osenai: false,
      shirase: [],
      kieta: [],
    });
  });
});
