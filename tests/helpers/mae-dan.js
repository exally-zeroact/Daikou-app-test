'use strict';
// 直す前の料金の部品の写しを、段の数え方だけ今の決め（司さん 2027-01-02＝基本と同じ切り上げ）に置き換えて読む。
//   写しのファイルは1バイトも変えない。置き換えるのは1か所だけ（2か所・0か所なら投げる）＝他の違いは今まで通り赤になる。
//   段の額そのものは tests/unit/ryokin-dan-kazoe.test.js が手計算の表で見る。
const fs = require('fs');
const Module = require('module');
const FURUI = 'Math.floor(tierDist / ad) + 1';
function yomuDan(p) {
  const src = fs.readFileSync(p, 'utf8');
  if (src.split(FURUI).length !== 2) throw new Error('段の式が1か所でない: ' + p);
  const m = new Module(p, null);
  m.filename = p;
  m.paths = Module._nodeModulePaths(require('path').dirname(p));
  m._compile(src.replace(FURUI, 'Math.ceil(tierDist / ad)'), p);
  return m.exports;
}
module.exports = { yomuDan };
