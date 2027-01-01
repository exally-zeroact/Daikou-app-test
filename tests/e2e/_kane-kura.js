// ★作り物の 倉庫（売上表・月次集計の お金の 試験で 使う）★ 2026-12-20 U2b2
//   uriage-kane-hi-onaji.spec.js の 倉庫と 同じ 決まり（select の 列だけ 返す・窓は company_id で 400・日の gte/lt/lte を 守る）
//   bad＝[表の 名] … その 表は 400 で 返す（読めない 場合）
const fs = require('fs');
const path = require('path');

function kuraJi(T, co, list, bad) {
  const moto = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'dk-session.js'), 'utf8');
  const body = function (T, co, list, bad) {
    const S = window.DKSession;
    function rows(p) {
      const s = String(p);
      const na = s.split('?')[0];
      if (bad.indexOf(na) >= 0) return null;
      const q = new URLSearchParams(s.split('?')[1] || '');
      let a = (T[na] || []).slice();
      let sel = null;
      let ng = false;
      q.forEach(function (v, k) {
        if (k === 'select') {
          sel = v === '*' ? null : v.split(',');
          return;
        }
        if (k === 'order' || k === 'limit' || k === 'offset' || k === 'on_conflict') return;
        if (k === 'company_id' && /^dk_meisai_/.test(na)) ng = true;
        const i = v.indexOf('.');
        const op = v.slice(0, i);
        const val = v.slice(i + 1);
        function c(x) {
          if (x === undefined) return undefined;
          return /_at$/.test(k) ? new Date(x).getTime() : String(x);
        }
        a = a.filter(function (r) {
          if (k === 'company_id') return r.company_id === undefined || 'eq.' + r.company_id === v;
          if (v === 'not.is.null') return r[k] !== null && r[k] !== undefined;
          const x = c(r[k]);
          const y = /_at$/.test(k) ? new Date(val).getTime() : val;
          if (x === undefined) return false;
          if (op === 'gte') return x >= y;
          if (op === 'gt') return x > y;
          if (op === 'lt') return x < y;
          if (op === 'lte') return x <= y;
          if (op === 'eq') return String(r[k]) === val;
          return true;
        });
      });
      if (ng) return null;
      const off = Number(q.get('offset') || 0);
      const lim = q.get('limit') ? Number(q.get('limit')) : a.length;
      a = a.slice(off, off + lim);
      return a.map(function (r) {
        if (!sel) return r;
        const o = {};
        sel.forEach(function (k2) {
          if (k2 in r) o[k2] = r[k2];
        });
        return o;
      });
    }
    function res(x) {
      return Promise.resolve(
        x === null
          ? {
              ok: false,
              status: 400,
              json: function () {
                return Promise.resolve({ code: 'x' });
              },
            }
          : {
              ok: true,
              status: 200,
              json: function () {
                return Promise.resolve(x);
              },
            }
      );
    }
    window.__okutta = [];
    window.__T = T; // 倉庫の 行（書く 試験が 差し替える）
    S.ensure = function () {
      return Promise.resolve({ token: 'd' });
    };
    S.goLogin = function () {};
    S.logout = function () {};
    S.rememberedCompanyId = function () {
      return co.company_id;
    };
    S.pickCompany = function () {
      return { mode: 'one', company: co, list: list };
    };
    S.myCompanies = function () {
      return res(list);
    };
    S.rest = function (s, p, opts) {
      if (opts && opts.method === 'POST') {
        window.__okutta.push({ p: String(p), body: opts.body });
        return res([]);
      }
      return res(rows(p));
    };
    S.softList = function (s, p, st) {
      if (st) st.tried++;
      const x = rows(p);
      if (x === null) {
        if (st) st.failed++;
        return Promise.resolve([]);
      }
      return Promise.resolve(x);
    };
  };
  return (
    moto +
    ';(' +
    body.toString() +
    ')(' +
    [T, co, list, bad || []].map((x) => JSON.stringify(x)).join(',') +
    ');'
  );
}

// 開く（時計を 止め・倉庫を 差し替える）
async function hiraku(page, url, o) {
  await page.clock.setFixedTime(new Date(o.ima || '2027-01-10T12:00:00+09:00'));
  await page.route('**/js/dk-session.js*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: kuraJi(o.T, o.co, o.list || [o.co], o.bad),
    })
  );
  await page.setViewportSize(o.size || { width: 1280, height: 900 });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
}

module.exports = { kuraJi, hiraku };
