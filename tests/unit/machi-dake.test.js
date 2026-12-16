// ★2026-12-16 司さん「今治市いらんやろ」★ メーターの地名は 県と 市・郡を 外して 町から（見せ方だけ）
'use strict';
const path = require('path');
const { readFileSync } = require('fs');

const src = readFileSync(path.join(__dirname, '..', '..', 'index-src', '3600.js'), 'utf8');
const m = src.match(/window\.dkMachiDake = (function \(a\) \{[\s\S]*?\n {10}\});/);
// eslint-disable-next-line no-new-func
const machi = m ? new Function('return (' + m[1] + ')')() : null;

describe('★メーターの地名は 町から★', () => {
  it('関数が 在る', () => {
    expect(machi, 'index-src/3600.js に window.dkMachiDake が 無い').toBeTypeOf('function');
  });
  const KOTAE = [
    ['今治市別宮町', '別宮町'],
    ['愛媛県今治市別宮町', '別宮町'],
    ['上浮穴郡久万高原町東明神', '久万高原町東明神'],
    ['松山市南久米町', '南久米町'],
    ['四日市市本町', '本町'],
    ['野々市市本町', '本町'],
    ['市川市八幡', '八幡'],
    ['十日町市本町', '本町'],
    ['郡山市駅前', '駅前'],
    ['広島市中区紙屋町', '中区紙屋町'],
    ['神奈川県横浜市西区', '西区'],
    ['東京都千代田区丸の内', '千代田区丸の内'],
    ['今治市', '今治市'],
    ['', ''],
  ];
  for (const [a, b] of KOTAE) {
    it(`${a || '(空)'} → ${b || '(空)'}`, () => {
      expect(machi(a)).toBe(b);
    });
  }
  it('札（3693.js）と 空車中（3600.js）の 両方が 使っている', () => {
    const s3693 = readFileSync(path.join(__dirname, '..', '..', 'index-src', '3693.js'), 'utf8');
    expect(s3693).toContain('window.dkMachiDake(a)');
    expect(src).toContain('window.dkMachiDake(_addr)');
  });
});
