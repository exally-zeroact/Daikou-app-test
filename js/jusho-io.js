// ============================================================
// 端末の io（J3c-b1・2026-12-20）＝jusho-sochi.js の prepare に 渡す {inflate, sha256}
//   出来上がりの定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11a_2026-12-20.md 要件3
//   inflate(u8)→Promise<u8>：DecompressionStream('deflate-raw') を 終わりまで 読む（塊は Response が 全部 繋ぐ）
//   sha256(u8)→Promise<16進>：crypto.subtle.digest
//   API が 無い → Promise を 断る → prepare は ok:false（'inflate'／'throw'）＝今の 本番の 道
//   ★J3c-b1 では どこからも 読まない（index.html・sw.js に 載せない）★
// ============================================================
/* global module */
(function (root, factory) {
  'use strict';
  let api;
  if (typeof module !== 'undefined' && module.exports) {
    api = factory();
    module.exports = api;
  } else {
    api = factory();
    root.JushoIo = api;
  }
  api.__src = factory.toString();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function inflate(u8) {
    try {
      if (
        typeof DecompressionStream === 'undefined' ||
        typeof Blob === 'undefined' ||
        typeof Response === 'undefined'
      )
        return Promise.reject(new Error('jusho-io: DecompressionStream が 無い'));
      const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(s).arrayBuffer().then(function (b) {
        return new Uint8Array(b);
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function sha256(u8) {
    try {
      if (typeof crypto === 'undefined' || !crypto.subtle)
        return Promise.reject(new Error('jusho-io: crypto.subtle が 無い'));
      return crypto.subtle.digest('SHA-256', u8).then(function (b) {
        const a = new Uint8Array(b);
        let s = '';
        for (let i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
        return s;
      });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  return { v: 1, inflate: inflate, sha256: sha256 };
});
