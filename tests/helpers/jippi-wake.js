// ============================================================
// 月次集計の「もとの 記録が 読めない」止めの 字（shukei.html の jippiWake）を 切り出して 動かす 2027-01-01 J9e4c
//   使う 所＝tests/unit/genkin-keihi-b・denshi-meter-jimusho・denshi-uchi-shukei・tome-riyuu
//   st＝読みの 今。書いて いない 物は「全部 読めた・電子決済の 列が 在る 線」。★期待する 字は ここに 置かない★（試験に 手で 書く）
// ============================================================
const fs = require('fs');
const path = require('path');

const sk = fs
  .readFileSync(path.resolve(__dirname, '..', '..', 'shukei.html'), 'utf8')
  .replace(/\r\n/g, '\n');
function kiru(kara, made) {
  const a = sk.indexOf(kara);
  const b = sk.indexOf(made, a);
  if (a < 0 || b < 0) throw new Error('shukei.html に 無い：' + kara);
  return sk.slice(a, b + made.length);
}
const NA = [
  'kindsYomenai',
  'yomenaiNa',
  'tsunagu',
  'errAto',
  'kamiAto',
  'denshiYomenai',
  'jippiWake',
  'jippiDameBun',
  'jippiErrBun',
  'jippiKamiBun',
];

function jippi(st) {
  const kazu = (n) => ({ tried: 1, failed: n || 0 });
  const hako = {
    JIPPI_YOMI: kazu(st.jippi),
    TEIRE_YOMI: kazu(st.teire),
    KYOTSU_YOMI: kazu(st.kyotsu),
    KINDS_YOMI: kazu(st.kinds),
    LOAD: kazu(st.load),
    RAW: { expenseKinds: 'ek' in st ? st.ek : [], edits: st.edits || [] },
    KINDS_GENKIN_DAME: !!st.gd,
    METER: { dame: st.meter || '' },
    DENSHI: { dame: st.denshi || '' },
    MITA: { dame: st.mita || '' },
    TE: { dame: st.te || '' },
    DENSHI_SEN: st.sen || 'aru',
    DENSHI_OCHI: 'ochi' in st ? st.ochi : [],
  };
  const src =
    kiru('        var TOMARI_JI = ', ';\n') +
    NA.map((n) => kiru('        function ' + n + '(', '\n        }\n')).join('') +
    '\nreturn { yomenaiNa, jippiDameBun, jippiErrBun, jippiKamiBun };';
  return new Function(...Object.keys(hako), src)(...Object.values(hako));
}
// 上（#err）・紙の 所（#kamiMsg）・細かい 表 の 字
function jippiJi(st) {
  const f = jippi(st);
  return { err: f.jippiErrBun(), kami: f.jippiKamiBun(), hyou: f.jippiDameBun() };
}

module.exports = { jippi, jippiJi };
