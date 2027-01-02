// 給料の1人の画面：夜の割増を決めている会社で、車の時刻が無い日だけ「夜の割増なし（時刻がない）」を出す 2027-01-01
//   わざと壊す：yoruNashi の span の見方を外す ⇒ 赤
const { yomuGamen } = require('../helpers/gamen-src.js');
const path = require('path');

const SRC = yomuGamen(path.join(__dirname, '..', '..', 'kyuryo.html'));

function tsukuru(yakan, cars) {
  const a = SRC.indexOf('function yoruNashi(');
  const b = SRC.indexOf('function msHako(');
  expect(a).toBeGreaterThan(-1);
  expect(b).toBeGreaterThan(a);
  const PayrollDaily = {
    settingsOn: () => ({ extra: { yakan } }),
    dayInput: () => ({ yakanByCar: cars }),
  };
  return new Function('PayrollDaily', 'CTX', SRC.slice(a, b) + ';return yoruNashi;')(
    PayrollDaily,
    {}
  );
}
const YAKAN = { mult: 1.25 };
const HI = { worked: true, date: '2026-10-01', car: 'd1' };

describe('夜の割増なしの字は、時刻が無い日だけ', () => {
  it('時刻が無い日（span 0・車の控え無し）＝出す', () => {
    expect(tsukuru(YAKAN, { d1: { span: 0, yakan: 0 } })(HI)).toBe(true);
    expect(tsukuru(YAKAN, {})(HI)).toBe(true);
  });
  it('時刻が在る日＝夜に掛からなくても出さない', () => {
    expect(tsukuru(YAKAN, { d1: { span: 300, yakan: 0 } })(HI)).toBe(false);
    expect(tsukuru(YAKAN, { d1: { span: 300, yakan: 120 } })(HI)).toBe(false);
  });
  it('夜の割増を決めていない・働いていない日＝出さない', () => {
    expect(tsukuru(null, {})(HI)).toBe(false);
    expect(tsukuru(YAKAN, {})({ ...HI, worked: false })).toBe(false);
  });
});
