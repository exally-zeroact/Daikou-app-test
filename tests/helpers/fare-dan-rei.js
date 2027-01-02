'use strict';
// 段（距離で変わる料金）の 形の 例＝[名, 生の JSON の 字, よいか]。置き場（danKatachi）と 倉庫の 門（dk_fare_dan_yoi）に 同じ 字を 通す
const KOU = [
  { from_m: 2000, to_m: 10000, add_distance_m: 500, add_fare: 100 },
  { from_m: 10000, to_m: 20000, add_distance_m: 450, add_fare: 100 },
  { from_m: 20000, to_m: null, add_distance_m: 400, add_fare: 100 },
];
const utsu = (o) => JSON.parse(JSON.stringify(o));
// 正しい 料金。naosu で 1か所 変える
function kou(naosu) {
  const c = {
    base_fare: 1300,
    base_distance_m: 2000,
    add_fare: 100,
    add_distance_m: 500,
    rounding: 10,
    tiersEnabled: true,
    tiers: utsu(KOU),
  };
  if (naosu) naosu(c);
  return c;
}
const r = (na, yoi, naosu) => [na, JSON.stringify(kou(naosu)), yoi];
const REI = [
  r('正しい 3段', true),
  r('最後が 数（先は 増えない）', true, (c) => (c.tiers[2].to_m = 30000)),
  r('1段・ずっと', true, (c) => (c.tiers = [{ ...KOU[2], from_m: 2000 }])),
  r('「まで」の 欄なし＝ずっと', true, (c) => delete c.tiers[2].to_m),
  r('小数', true, (c) => (c.tiers[0].to_m = c.tiers[1].from_m = 9999.5)),
  r('基本の距離 0', true, (c) => (c.base_distance_m = c.tiers[0].from_m = 0)),
  r('円 0', true, (c) => (c.tiers[1].add_fare = 0)),
  r('段が 切なら 見ない', true, (c) => ((c.tiersEnabled = false), (c.tiers[1].from_m = 1))),
  r('段が 切・から null', true, (c) => ((c.tiersEnabled = false), (c.tiers[1].from_m = null))),
  r('段 0行', true, (c) => (c.tiers = [])),
  r('段の 欄なし', true, (c) => delete c.tiers),
  r('段が 配列で ない', true, (c) => (c.tiers = { 0: 1 })),
  r('段 0行・基本 ""', true, (c) => ((c.tiers = []), (c.base_distance_m = ''))),
  r('入切の 欄なし・正しい', true, (c) => delete c.tiersEnabled),
  r('入切の 欄なし・重なり', false, (c) => (delete c.tiersEnabled, (c.tiers[1].from_m = 8000))),
  r('入切 null・重なり', false, (c) => ((c.tiersEnabled = null), (c.tiers[1].from_m = 8000))),
  r('入切が 字の false・重なり', false, (c) => {
    c.tiersEnabled = 'false';
    c.tiers[1].from_m = 8000;
  }),
  r('重なり', false, (c) => (c.tiers[1].from_m = 8000)),
  r('すき間', false, (c) => (c.tiers[1].from_m = 12000)),
  r('逆順', false, (c) => c.tiers.reverse()),
  r('ずっと が 途中', false, (c) => (c.tiers[0].to_m = null)),
  r('ずっと が 2つ', false, (c) => (c.tiers[1].to_m = null)),
  r('null の 行', false, (c) => c.tiers.splice(1, 0, null)),
  r('行が 数', false, (c) => (c.tiers[2] = 5)),
  r('先頭が 基本の距離と 違う', false, (c) => (c.base_distance_m = 3000)),
  r('基本 ""', false, (c) => (c.base_distance_m = '')),
  r('基本の 欄なし', false, (c) => delete c.base_distance_m),
  r('基本 null・から null', false, (c) => (c.base_distance_m = c.tiers[0].from_m = null)),
  r('基本 マイナス', false, (c) => (c.base_distance_m = c.tiers[0].from_m = -1)),
  r('まで＝から', false, (c) => (c.tiers[0].to_m = c.tiers[1].from_m = 2000)),
  r('まで が 字', false, (c) => (c.tiers[0].to_m = '10000')),
  r('から が 字', false, (c) => (c.tiers[1].from_m = '10000')),
  r('から の 欄なし', false, (c) => delete c.tiers[1].from_m),
  r('ごと 0', false, (c) => (c.tiers[1].add_distance_m = 0)),
  r('ごと null', false, (c) => (c.tiers[1].add_distance_m = null)),
  r('ごと の 欄なし', false, (c) => delete c.tiers[1].add_distance_m),
  r('円 マイナス', false, (c) => (c.tiers[1].add_fare = -1)),
  r('円 が 字', false, (c) => (c.tiers[1].add_fare = '100')),
  r('円 の 欄なし', false, (c) => delete c.tiers[1].add_fare),
];
module.exports = { kou, REI };
