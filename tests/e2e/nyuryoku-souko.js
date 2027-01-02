// ============================================================
// ★入力の 画面（nyuryoku.html）と 給料の 画面を 同じ 作り物の 倉庫で 開く★ 2026-10-23
//
//   時数・乗った人を 入力の 画面へ 移した（司さん 10-23）ので、
//   「入力で 打つ → 倉庫に 入る → 給料の 明細が その 行で 計算する」を 1本で 通す 為の 仕掛け。
//   倉庫は 頁の 中の 1つの 入れ物（window.__F）。POST（on_conflict）は 重ねて 入れ、DELETE は 消す。
//   読みは 本物と 同じく eq / gte / lt / lte で 絞り、select= の 列だけ 返す。
//   ★本物の DKSession を 読んだ 後ろに 上書きを 足す★（softList・newLoadState などの 中身は 本物が 動く）
// ============================================================
const fs = require('fs');
const path = require('path');
const { seikyuHi, seikyuKoto } = require('./nyuryoku-seikyu-hi-souko.js');

const F0 = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'kyuryo-real.json'), 'utf8')
);
const CO = F0.settings[0].company_id;
const CAR1 = '00000000-0000-4000-9000-000000000001';
const CAR2 = '00000000-0000-4000-9000-000000000002';
const TARO = 'ec8d275b-38c0-4d9f-b471-eeb10226a6a9';
const JIRO = '46a60d53-02b7-47ef-829e-6fd03cee1a31';
const SABURO = 'd5d0c7da-4b13-455a-92e4-462137f4424c';
const S1 = '00000000-0000-4000-a000-000000000001';
const S9 = '00000000-0000-4000-a000-000000000009';

// 8/1 は 乗った人を 空に し、1号車に 2回目の 業務（1時間・1,000円）を 足す
//   ＝今の 給料の「時数を入れる」で 同じ 入力を した 時の 額を 測った 材料（下の KIJUN）
function zairyou(tweak) {
  const F = JSON.parse(JSON.stringify(F0));
  F.workHours = F.workHours.filter((w) => w.work_date !== '2026-08-01');
  F.shifts.push({
    shift_id: S9,
    device_id: CAR1,
    started_at: '2026-08-01 05:00:00+00',
    ended_at: '2026-08-01 06:00:00+00',
    elapsed_sec: 3600,
    fare_total_yen: 1000,
    trip_count: 1,
  });
  // 本物の 業務の 行は 会社を 持つ（画面は 会社で 絞って 読む）
  F.shifts.forEach((x) => (x.company_id = CO));
  F.edits = F.edits || [];
  F.manualDays = (F.manualDays || []).filter((m) => m.company_id === CO);
  if (tweak) tweak(F);
  F.shifts.forEach((x) => (x.company_id = x.company_id || CO));
  return F;
}

const TABLE = {
  dk_employees: 'emps',
  dk_device_labels: 'labels',
  dk_payroll_settings: 'settings',
  dk_shifts: 'shifts',
  dk_shift_edits: 'edits',
  dk_work_hours: 'workHours',
  dk_manual_days: 'manualDays',
  dk_pay_adjustments: 'adjustments',
  // 乗車の 履歴（2026-12-21 JOUHA・12-22 畳む）＝無い 材料は 空（今までと 同じ）
  dk_trips: 'trips',
  dk_jouha_naoshi: 'jouhaNaoshi',
  // メーターの 請求書の 窓＝{ shift_id, date, goukei }
  dk_meisai_gyoumu_goukei: 'goukei',
  // 会社が 足した 経費の 名前（無い 材料は 空＝初めの 3つ）
  dk_expense_kinds: 'kinds',
};

// 足した 経費の 関数（頁の 中へ 字で 入れる＝外の 物を 使わない）
function keihiKagi(F, p, b, co) {
  const kai = p === 'rpc/dk_keihi_kai';
  const k = b.p_kagi;
  const dame =
    typeof k !== 'string' ||
    k.length < 1 ||
    k.length > 64 ||
    ['toll', 'bridge', 'other', 'sales', 'trip_count', 'hours'].indexOf(k) >= 0 ||
    /_(yen|m|km)$/.test(k) ||
    !(Number.isInteger(b.p_yen) && b.p_yen >= 0) ||
    b.p_company !== co ||
    (kai && !(F.shifts || []).some((s) => s.shift_id === b.p_shift && s.company_id === co));
  if (dame) return { ok: false };
  const na = kai ? 'edits' : 'manualDays';
  const hyou = (F[na] = F[na] || []);
  let g = hyou.filter((x) =>
    kai ? x.shift_id === b.p_shift : x.work_date === b.p_hi && x.device_id === b.p_device
  )[0];
  if (g && g.expenses != null && (typeof g.expenses !== 'object' || Array.isArray(g.expenses)))
    return { ok: false };
  if (!g) {
    g = kai
      ? { shift_id: b.p_shift, company_id: co }
      : {
          company_id: co,
          work_date: b.p_hi,
          device_id: b.p_device,
          sales_yen: 0,
          hours: 0,
          toll_yen: 0,
          bridge_yen: 0,
          other_yen: 0,
          trip_count: 0,
        };
    hyou.push(g);
  }
  g.expenses = Object.assign({}, g.expenses, { [k]: b.p_yen });
  return { ok: true };
}

// 頁の 中で 動く 作り物（文字に して 本物の dk-session.js の 後ろに 足す）
function soukoJs(F, o) {
  const opt = o || {};
  return (
    ';(function(){var F=' +
    JSON.stringify(F) +
    ';var T=' +
    JSON.stringify(TABLE) +
    ';var OPT=' +
    JSON.stringify(opt) +
    ';var co={company_id:' +
    JSON.stringify(CO) +
    ',name:"作り物代行"};window.__F=F;window.__calls=[];' +
    'function tb(p){var t=String(p).split("?")[0];return T[t]?t:null;}' +
    'function prm(p){var q=String(p).split("?")[1]||"";return q.split("&").filter(Boolean).map(function(x){var i=x.indexOf("=");return [decodeURIComponent(x.slice(0,i)),decodeURIComponent(x.slice(i+1))];});}' +
    'function tm(x){return Date.parse(String(x).replace(" ","T").replace(/([+-][0-9][0-9])$/,"$1:00"));}' +
    'function cmpv(a,b,k){if(k==="started_at"){return tm(a)-tm(b);}a=String(a==null?"":a);b=String(b);return a<b?-1:a>b?1:0;}' +
    'function hit(r,ps){return ps.every(function(kv){var k=kv[0],v=kv[1];if(["select","order","limit","offset","on_conflict"].indexOf(k)>=0)return true;var i=v.indexOf(".");var op=v.slice(0,i),val=v.slice(i+1);' +
    'if(op==="eq")return String(r[k]==null?"":r[k]).slice(0,val.length===10&&/date/.test(k)?10:undefined)===val;if(op==="gte")return cmpv(r[k],val,k)>=0;if(op==="lt")return cmpv(r[k],val,k)<0;if(op==="lte")return cmpv(r[k],val,k)<=0;' +
    'if(op==="not"&&val==="is.true")return r[k]!==true;if(op==="not"&&val==="is.null")return r[k]!=null;return true;});}' +
    // 手の 行の 窓の 請求書の 列（2027-01-02 B9）＝材料に 無ければ「額も 事も 無い」。OPT.hiNai＝列が 無い 古い 倉庫
    'function mado(t,r){return t==="dk_manual_days"&&!OPT.hiNai?Object.assign({seikyu_hi_yen:null,seikyu_jun:null,seikyu_ato:0,seikyu_ban:null,seikyu_at:null},r):r;}' +
    // 会社の 壁（本物の 倉庫の RLS と 同じ＝別の 会社の 行は 見えない）
    'function rows(p){var t=tb(p);if(!t)return [];var ps=prm(p);var a=(F[T[t]]||[]).filter(function(r){return (!r.company_id||r.company_id===co.company_id)&&hit(r,ps);}).map(function(r){return mado(t,r);});' +
    'var sel=ps.filter(function(x){return x[0]==="select";})[0];if(sel&&sel[1]!=="*"){var c=sel[1].split(",");a=a.map(function(r){var o={};c.forEach(function(k){if(k in r)o[k]=r[k];});return o;});}' +
    'return JSON.parse(JSON.stringify(a));}' +
    'function kaku(p,o){var t=tb(p);var m=o.method;var ps=prm(p);if(!t)return;var arr=F[T[t]]=F[T[t]]||[];' +
    'if(m==="DELETE"){F[T[t]]=arr.filter(function(r){return !hit(r,ps);});return;}' +
    'var b=JSON.parse(o.body);var oc=(ps.filter(function(x){return x[0]==="on_conflict";})[0]||[0,""])[1].split(",").filter(Boolean);' +
    'var f=null;arr.forEach(function(r){if(oc.length&&oc.every(function(k){return String(r[k])===String(b[k]);}))f=r;});' +
    'var mae=f?JSON.parse(JSON.stringify(f)):null;if(f)Object.assign(f,b);else arr.push(t==="dk_manual_days"?Object.assign({sales_yen:0,hours:0,toll_yen:0,bridge_yen:0,other_yen:0,trip_count:0,expenses:{}},b):b);if(t==="dk_shift_edits")teMake(mae,b);}' +
    // M1c 2027-01-02：回の 欄の 額が 変わったら（空は 除く）同じ 車日の 手の 行を make に する（倉庫の 引き金 dk_te_jun_edits と 同じ・列が 在る 行だけ）
    'function hiOf(x){return new Date(tm(x)+9*3600000).toISOString().slice(0,10);}' +
    'function teMake(mae,b){(F.shifts||[]).filter(function(x){return x.shift_id===b.shift_id&&x.excluded!==true;}).forEach(function(sh){' +
    'var v=b.denshi_uchi_yen;if(v!=null&&!(mae&&mae.denshi_uchi_yen===v))' +
    '(F.manualDays||[]).forEach(function(m){if(m.device_id===sh.device_id&&String(m.work_date).slice(0,10)===hiOf(sh.started_at)&&m.denshi_yen&&"denshi_jun" in m)m.denshi_jun="make";});});}' +
    'var S=window.DKSession;if(!S){window.__dameSession=1;return;}' +
    'S.ensure=function(){return Promise.resolve({access_token:"t"});};S.goLogin=function(){};S.logout=function(){};' +
    'S.rememberedCompanyId=function(){return co.company_id;};S.pickCompany=function(){return {mode:"one",company:co};};' +
    'S.myCompanies=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve([co]);}});};' +
    // OPT.osoi＝{表の 頭: ミリ秒}（その 書き込みの 返事を 遅らせる）／OPT.dame＝[表の 頭]（その 書き込みを 断る）
    'function henji(ok,st,j){return {ok:ok,status:st,text:function(){return Promise.resolve("");},json:function(){return Promise.resolve(j);}};}' +
    // OPT.yomiDame＝[道の 頭]（その 読みを 500 で 断る＝通信で 読めない 形）2026-10-25
    //   OPT.yomiSt＝その 断り方（数＝その status で 返す・"throw"＝通信が 切れて fetch が 投げる 形）
    // DENSHI1 2026-12-19：電子決済の 打つ 列の 測り＝既定は 無い 線（400＋42703・2欄）。OPT.denshiSen＝"aru"（在る）／"yomenai"（500）
    //   口 rpc/dk_denshi_uchi_mita＝倉庫と 同じ：その 車日の 全部の 回の 印（ochi_at）・kieta を null・印が 在れば 保存した 回 以外の 打った 額も null
    //   OPT.mitaDame＝口が 転ぶ（500）
    'function mita(sid){var sh=F.shifts||[];var me=sh.filter(function(x){return x.shift_id===sid;})[0];if(!me)return {ok:false};var hi=new Date(tm(me.started_at)+9*3600000).toISOString().slice(0,10);' +
    'var ids=sh.filter(function(x){return x.device_id===me.device_id&&new Date(tm(x.started_at)+9*3600000).toISOString().slice(0,10)===hi;}).map(function(x){return x.shift_id;});' +
    'var ochi=sh.some(function(x){return ids.indexOf(x.shift_id)>=0&&x.denshi_uchi_ochi_at!=null;});sh.forEach(function(x){if(ids.indexOf(x.shift_id)>=0)x.denshi_uchi_ochi_at=null;});' +
    '(F.edits||[]).forEach(function(e){if(ids.indexOf(e.shift_id)<0)return;e.denshi_uchi_kieta=null;if(ochi&&e.shift_id!==sid)e.denshi_uchi_yen=null;});return {ok:true};}' +
    // 車×日の 請求書の 口（2027-01-02 B9）。別の 画面が 打つ・外の 直しは 試験が 直に 呼ぶ（__hi・__koto）
    'var hi=' +
    seikyuHi.toString() +
    ';var koto=' +
    seikyuKoto.toString() +
    // T2 2027-01-02：足した 経費を 鍵1つだけ 直す 関数（supabase/apply-keihi-1kagi.sql と 同じ 断り）
    ';var keihi=' +
    keihiKagi.toString() +
    // __zure＝倉庫の 時計 − 端末の 時計（ミリ秒）
    ';function ima(){return Date.now()+(window.__zure||0);}' +
    'window.__hi=function(b){return hi(F,b,co.company_id,ima());};window.__koto=function(h,d,k,t){return koto(F,h,d,k,t);};' +
    'S.rest=function(s,p,o){var m=(o&&o.method)||"GET";if(String(p).indexOf("select=denshi_uchi_yen&limit=1")>=0){if(OPT.denshiSen==="aru")return Promise.resolve(henji(true,200,rows(p)));if(OPT.denshiSen==="yomenai")return Promise.resolve(henji(false,500,{}));return Promise.resolve(henji(false,400,{code:"42703"}));}' +
    'if(String(p).indexOf("rpc/dk_denshi_uchi_mita")===0){var bb=JSON.parse(o.body);window.__calls.push({p:p,m:"POST",b:bb});if(OPT.mitaDame)return Promise.resolve(henji(false,500,{}));return Promise.resolve(henji(true,200,mita(bb.p_shift_id)));}' +
    // 倉庫の 時計（__imaDame＝転ぶ・__imaKazu＝訊いた 数）。__calls には 入れない
    'if(String(p)==="rpc/dk_ima"){window.__imaKazu=(window.__imaKazu||0)+1;if(window.__imaDame||OPT.imaDame)return Promise.resolve(henji(false,500,{}));return Promise.resolve(henji(true,200,new Date(ima()).toISOString()));}' +
    // OPT.dame に rpc/dk_seikyu_hi＝転ぶ（500）・OPT.kuchi＝"nai"（関数が 無い・404）・"toji"（口が 閉じて いる・42501）
    'if(String(p).indexOf("rpc/dk_seikyu_hi")===0){var ub=JSON.parse(o.body);window.__calls.push({p:p,m:"POST",b:ub});' +
    'if(OPT.kuchi==="nai")return Promise.resolve(henji(false,404,{code:"PGRST202"}));if(OPT.kuchi==="toji")return Promise.resolve(henji(false,403,{code:"42501"}));if((OPT.dame||[]).indexOf(p)>=0)return Promise.resolve(henji(false,500,{}));' +
    'return Promise.resolve(henji(true,200,hi(F,ub,co.company_id,ima())));}' +
    'if(String(p).indexOf("dk_manual_days?select=seikyu_hi_yen&limit=1")===0&&OPT.hiNai)return Promise.resolve(henji(false,400,{code:"42703"}));' +
    // OPT.keihiNai＝関数が 無い（404）・OPT.dame に 関数の 道＝転ぶ（500）
    'if(String(p).indexOf("rpc/dk_keihi_")===0){var kb=JSON.parse(o.body);window.__calls.push({p:p,m:"POST",b:kb});' +
    'if(OPT.keihiNai)return Promise.resolve(henji(false,404,{code:"PGRST202"}));if((OPT.dame||[]).indexOf(p)>=0)return Promise.resolve(henji(false,500,{}));' +
    'return Promise.resolve(henji(true,200,keihi(F,p,kb,co.company_id)));}' +
    // M1c：手の 行の 読み直し（1車だけ）。OPT.teDame＝転ぶ／OPT.teTome＝返事を window.__te に 貯める（試験が 好きな 順に 返す・中身は 訊いた 時の 姿）
    'if(m==="GET"&&/^dk_manual_days[?]select=[*]/.test(String(p))){(window.__teYomi=window.__teYomi||[]).push(p);var th=OPT.teDame?henji(false,500,{}):henji(true,200,rows(p));' +
    'if(!OPT.teTome)return Promise.resolve(th);return new Promise(function(ok){(window.__te=window.__te||[]).push(function(){ok(th);});});}' +
    'if(m==="GET"&&(OPT.yomiDame||[]).some(function(x){return String(p).indexOf(x)===0;})){if(OPT.yomiSt==="throw")return Promise.reject(new Error("Failed to fetch"));return Promise.resolve(henji(false,OPT.yomiSt||500,{}));}if(m==="GET")return Promise.resolve(henji(true,200,rows(p)));' +
    'window.__calls.push({p:p,m:m,b:o&&o.body?JSON.parse(o.body):null});var t=tb(p)||"";' +
    // 窓の 古い 名 seikyu_yen へ 書く＝倉庫が 断る（0A000・B12）
    'if(t==="dk_manual_days"&&o&&o.body&&"seikyu_yen" in JSON.parse(o.body))return Promise.resolve(henji(false,400,{code:"0A000"}));' +
    'var dame=(OPT.dame||[]).indexOf(t)>=0;var ms=(OPT.osoi||{})[t]||0;' +
    'return new Promise(function(ok){setTimeout(function(){if(dame){ok(henji(false,500,{}));return;}kaku(p,o);ok(henji(true,201,[]));},ms);});};' +
    'S.softList=function(s,p,st){if(st)st.tried++;if((OPT.yomenai||[]).indexOf(tb(p))>=0){if(st)st.failed++;return Promise.resolve([]);}return Promise.resolve(rows(p));};' +
    '})();'
  );
}

async function sessWoKaeru(page, F, o) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const body = moto + soukoJs(F, o);
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: body })
  );
  await page.route('**/auth/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"u1"}' })
  );
}

// 入力の 画面を その 日で 開く（日本の 2026-08-05 12時に 時計を 止める）
async function nyuryokuWoHiraku(page, F, hi, o) {
  await sessWoKaeru(page, F, o);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date('2026-08-05T03:00:00Z'));
  await page.goto('/nyuryoku.html?hi=' + hi, { waitUntil: 'domcontentloaded' });
  // 読み終わる まで 待つ（o.tomeOk＝止めの 字が 出たまま の 道を 見る 時）
  await page.waitForFunction(
    (tomeOk) =>
      document.querySelectorAll('#shaList .sha[data-car]').length > 0 &&
      (tomeOk
        ? !/読み込み中/.test((document.getElementById('tomeJi') || {}).textContent || '')
        : !document.getElementById('tomeJi')),
    !!(o && o.tomeOk),
    { timeout: 15000 }
  );
}

function kuruma(page, dev) {
  return page.locator('#shaList .sha[data-car="' + dev + '"]');
}
// ★開いてから 打つ★（畳んで いる 車は 名前を 押して 開く）
async function akeru(page, dev) {
  const k = kuruma(page, dev);
  if (!(await k.locator('.sha-atama[data-akeru]').count())) return k; // 畳まない 形（畳む 前の 版）
  if (!/\baku\b/.test((await k.getAttribute('class')) || '')) await k.locator('.sha-atama').click();
  await page.waitForFunction((d) => {
    const el = document.querySelector('#shaList .sha[data-car="' + d + '"]');
    return el && el.classList.contains('aku');
  }, dev);
  return k;
}
// 打って 欄を 離れる（change）＝保存が 走る
async function utsu(loc, v) {
  await loc.fill(v);
  await loc.blur();
}
// 書き込みの 返事を 全部 待つ（順番待ちの 数が 0）
async function machi(page) {
  await page.waitForTimeout(500);
}

// 給料の 画面を 同じ 倉庫で 開き、8月 1〜10日の 明細の 額を 読む
async function kyuryoNoGaku(page, F) {
  await sessWoKaeru(page, F);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date('2026-08-05T03:00:00Z'));
  await page.goto('/kyuryo.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__paper && window.__paper.ninzu() > 0, null, {
    timeout: 20000,
  });
  return page.evaluate(() => {
    const P = window.__paper;
    const r = {};
    for (let i = 0; i < P.ninzu(); i++) {
      const e = P.emp(i);
      r[e.employee_id] = { totalPay: e.totalPay, totalHours: e.totalHours };
    }
    return r;
  });
}

module.exports = {
  F0,
  CO,
  CAR1,
  CAR2,
  TARO,
  JIRO,
  SABURO,
  S1,
  S9,
  zairyou,
  soukoJs,
  sessWoKaeru,
  nyuryokuWoHiraku,
  kuruma,
  akeru,
  utsu,
  machi,
  kyuryoNoGaku,
};
