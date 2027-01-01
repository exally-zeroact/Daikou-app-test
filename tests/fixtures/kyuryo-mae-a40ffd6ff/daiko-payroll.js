// js/daiko-payroll.js の a40ffd6ff の写し（注だけ外した・直さない）
/* eslint-disable */

(function (global) {
  'use strict';
  function n(v) {
    const x = typeof v === 'number' ? v : parseFloat(v);
    return isFinite(x) ? x : 0;
  }
  function arr(v) {
    return Array.isArray(v) ? v : [];
  }
  const DEFAULT_SETTINGS = {
    poolMode: 'others_total',
    deductReserveBeforeRate: true,
    reservePoolRate: 0.05,
    reserveOwnerRate: 0.05,
    roles: {
      '2種': { rate: 0.35, floor: 1150 },
      '1種': { rate: 0.3, floor: 1000 },
    },
  };
  function normExtra(x) {
    const out = {
      roles: {},
      kaisu: 0,
      kyori: 0,
      bunpai: 'ritsu',
      kyoriShu: 'jissha',
      kasanAto: false,
      wariMode: 'buai',
      wariHi: {},
      yakan: null,
      kasane: 'kakeru',
    };
    try {
      if (!x || typeof x !== 'object') return out;
      out.kaisu = n(x.kaisu);
      out.kyori = n(x.kyori);
      out.bunpai = x.bunpai === 'touwari' ? 'touwari' : 'ritsu';
      out.kyoriShu = x.kyoriShu === 'sou' ? 'sou' : 'jissha';
      out.kasanAto = x.kasanAto === true;
      out.wariMode = x.wariMode === 'zentai' ? 'zentai' : 'buai';
      out.kasane = x.kasane === 'tasu' ? 'tasu' : 'kakeru';
      const y = x.yakan && typeof x.yakan === 'object' ? x.yakan : null;
      const hm = function (v) {
        if (typeof v === 'number') return v >= 0 && v <= 24 * 60 ? v : -1;
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ''));
        if (!m) return -1;
        const t = Number(m[1]) * 60 + Number(m[2]);
        return t >= 0 && t <= 24 * 60 ? t : -1;
      };
      if (y && n(y.mult) > 1 && hm(y.kara) >= 0 && hm(y.made) >= 0 && hm(y.kara) !== hm(y.made)) {
        out.yakan = {
          kara: hm(y.kara),
          made: hm(y.made),
          mult: n(y.mult),
          mode: y.mode === 'zentai' ? 'zentai' : 'buai',
        };
      }
      const wh = x.wariHi && typeof x.wariHi === 'object' ? x.wariHi : {};
      Object.keys(wh).forEach(function (d) {
        const m = n(wh[d] && wh[d].mult);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d) && m > 0) {
          out.wariHi[d] = { mult: m, label: String((wh[d] && wh[d].label) || '') };
        }
      });
      const rs = x.roles && typeof x.roles === 'object' ? x.roles : {};
      Object.keys(rs).forEach(function (k) {
        const r = rs[k] || {};
        const dk = Array.isArray(r.dankai)
          ? r.dankai
              .map(function (t) {
                return { ijou: n(t && t.ijou), rate: n(t && t.rate) };
              })
              .filter(function (t) {
                return t.ijou > 0 && t.rate > 0;
              })
              .sort(function (a, b) {
                return a.ijou - b.ijou;
              })
          : [];
        out.roles[k] = {
          nikkyu: n(r.nikkyu),
          nikkyuMode: r.nikkyuMode === 'tasu' || r.nikkyuMode === 'takai' ? r.nikkyuMode : 'kawari',
          nikkyuHoshou: r.nikkyuHoshou !== false,
          dankai: dk,
        };
      });
    } catch (_) {}
    return out;
  }
  function normSettings(s) {
    try {
      const base = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      base.extra = normExtra(null);
      if (!s || typeof s !== 'object') return base;
      const out = {
        poolMode: typeof s.poolMode === 'string' ? s.poolMode : base.poolMode,
        deductReserveBeforeRate:
          s.deductReserveBeforeRate === undefined
            ? base.deductReserveBeforeRate
            : !!s.deductReserveBeforeRate,
        reservePoolRate:
          s.reservePoolRate === undefined ? base.reservePoolRate : n(s.reservePoolRate),
        reserveOwnerRate:
          s.reserveOwnerRate === undefined ? base.reserveOwnerRate : n(s.reserveOwnerRate),
        roles: {},
        extra: normExtra(s.extra),
      };
      const src = s.roles && typeof s.roles === 'object' ? s.roles : base.roles;
      Object.keys(src).forEach(function (k) {
        const r = src[k] || {};
        out.roles[k] = { rate: n(r.rate), floor: n(r.floor) };
      });
      if (!Object.keys(out.roles).length) out.roles = base.roles;
      return out;
    } catch (_) {
      const d = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
      d.extra = normExtra(null);
      return d;
    }
  }
  function carNet(c) {
    return n(c && c.sales) - n(c && c.expense);
  }
  function buildPool(input, st) {
    const cars = arr(input && input.cars);
    const owner = (input && input.owner) || {};
    if (st.poolMode === 'all_total') {
      let sales = n(owner.sales) - n(owner.expense);
      let hours = n(owner.hours);
      cars.forEach(function (c) {
        sales += carNet(c);
        hours += n(c && c.hours);
      });
      return { sales: sales, hours: hours };
    }
    let sales = 0;
    let hours = 0;
    cars.forEach(function (c) {
      sales += carNet(c);
      hours += n(c && c.hours);
    });
    return { sales: sales, hours: hours };
  }
  function hourlyOf(poolSales, poolHours, reserve, st) {
    const base = st.deductReserveBeforeRate ? poolSales - reserve : poolSales;
    if (!(poolHours > 0)) return 0;
    return base / poolHours;
  }
  function compute(input, settings) {
    try {
      const st = normSettings(settings);
      const owner = (input && input.owner) || {};
      const cars = arr(input && input.cars);
      const staff = arr(input && input.staff);
      const pool = buildPool(input, st);
      const allTotal = st.poolMode === 'all_total';
      const ownerNet = n(owner.sales) - n(owner.expense);
      const reserveForRate = pool.sales * st.reservePoolRate;
      const reservePool = allTotal ? (pool.sales - ownerNet) * st.reservePoolRate : reserveForRate;
      const reserveOwner = ownerNet * st.reserveOwnerRate;
      const perCarHourly = {};
      if (st.poolMode === 'per_car') {
        cars.forEach(function (c) {
          const net = carNet(c);
          const res = net * st.reservePoolRate;
          perCarHourly[String(c && c.id)] = hourlyOf(net, n(c && c.hours), res, st);
        });
      }
      const hourly = hourlyOf(pool.sales, pool.hours, reserveForRate, st);
      const has = function (v) {
        return v !== null && v !== undefined && v !== '' && isFinite(parseFloat(v));
      };
      const ex = st.extra || normExtra(null);
      const wari = ex.wariHi[(input && input.date) || ''];
      const mult = wari ? wari.mult : 1;
      const tbc = (input && input.tripsByCar) || {};
      const rows = staff.map(function (p) {
        const role = st.roles[(p && p.role) || ''] || { rate: 0, floor: 0 };
        const re = ex.roles[(p && p.role) || ''] || null;
        const hours = n(p && p.hours);
        const h = st.poolMode === 'per_car' ? n(perCarHourly[String(p && p.car)]) : hourly;
        let roleRate = role.rate;
        if (re && re.dankai.length) {
          let uri = pool.sales;
          if (st.poolMode === 'per_car') {
            const c0 = cars.filter(function (c) {
              return String(c && c.id) === String(p && p.car);
            })[0];
            uri = c0 ? carNet(c0) : 0;
          }
          re.dankai.forEach(function (t) {
            if (uri >= t.ijou) roleRate = t.rate;
          });
        }
        const rate = has(p && p.rate) ? n(p.rate) : roleRate;
        const floor = has(p && p.floor) ? n(p.floor) : role.floor;
        let byRate = h * rate * hours;
        let byFloor = floor * hours;
        let kasan = 0;
        if (ex.kaisu || ex.kyori) {
          const car = String(p && p.car);
          const t = tbc[car] || {};
          const km = n(ex.kyoriShu === 'sou' ? t.sou_m : t.jissha_m) / 1000;
          const daiGaku = ex.kaisu * n(t.trips) + ex.kyori * km;
          const crew = ((input && input.crewByCar) || {})[car] || [(p && p.role) || ''];
          if (ex.bunpai === 'touwari') {
            kasan = daiGaku / Math.max(1, crew.length);
          } else {
            const rr = function (y) {
              return n((st.roles[y] || {}).rate);
            };
            const goukei = crew.reduce(function (a, y) {
              return a + rr(y);
            }, 0);
            kasan =
              goukei > 0
                ? (daiGaku * rr((p && p.role) || '')) / goukei
                : daiGaku / Math.max(1, crew.length);
          }
        }
        let nikkyu = 0;
        if (re && re.nikkyu > 0 && hours > 0) {
          nikkyu = re.nikkyu;
          if (re.nikkyuMode === 'kawari') byRate = nikkyu;
          else if (re.nikkyuMode === 'tasu') byRate += nikkyu;
          else byRate = Math.max(byRate, nikkyu);
          if (!re.nikkyuHoshou) byFloor = 0;
        }
        let yRatio = 0;
        let yMult = 1;
        if (ex.yakan) {
          const yc = ((input && input.yakanByCar) || {})[String(p && p.car)] || {};
          yRatio = n(yc.span) > 0 ? Math.min(1, n(yc.yakan) / n(yc.span)) : 0;
          yMult = 1 + (ex.yakan.mult - 1) * yRatio;
        }
        const awase = function (a, b) {
          if (a === 1) return b;
          if (b === 1) return a;
          return ex.kasane === 'tasu' ? 1 + (a - 1) + (b - 1) : a * b;
        };
        let buaiM = 1;
        let zentaiM = 1;
        if (mult !== 1) {
          if (ex.wariMode === 'zentai') zentaiM = awase(zentaiM, mult);
          else buaiM = awase(buaiM, mult);
        }
        if (yMult !== 1) {
          if (ex.yakan.mode === 'zentai') zentaiM = awase(zentaiM, yMult);
          else buaiM = awase(buaiM, yMult);
        }
        if (!ex.kasanAto) byRate += kasan;
        if (buaiM !== 1) byRate *= buaiM;
        let pay = Math.max(byRate, byFloor);
        if (ex.kasanAto) pay += kasan;
        if (zentaiM !== 1) pay *= zentaiM;
        return {
          name: (p && p.name) || '',
          role: (p && p.role) || '',
          hours: hours,
          hourly: h,
          rate: rate,
          floor: floor,
          rateIsOwn: has(p && p.rate) && n(p.rate) !== role.rate,
          floorIsOwn: has(p && p.floor) && n(p.floor) !== role.floor,
          byRate: byRate,
          byFloor: byFloor,
          pay: pay,
          kasan: kasan,
          nikkyu: nikkyu,
          wariMult: mult,
          yakanRatio: yRatio,
          usedFloor: Math.round(byFloor) >= Math.round(byRate),
        };
      });
      const staffTotal = rows.reduce(function (a, r) {
        return a + r.pay;
      }, 0);
      const ownerShare = allTotal
        ? pool.sales - reservePool - reserveOwner - staffTotal
        : pool.sales - reservePool - staffTotal + ownerNet - reserveOwner;
      return {
        poolSales: pool.sales,
        poolHours: pool.hours,
        reservePool: reservePool,
        reserveOwner: reserveOwner,
        hourly: hourly,
        staff: rows,
        staffTotal: staffTotal,
        ownerShare: ownerShare,
      };
    } catch (_) {
      return {
        poolSales: 0,
        poolHours: 0,
        reservePool: 0,
        reserveOwner: 0,
        hourly: 0,
        staff: [],
        staffTotal: 0,
        ownerShare: 0,
      };
    }
  }
  const api = {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    normSettings: normSettings,
    compute: compute,
  };
  if (global) global.DaikoPayroll = api;
  if (typeof module !== 'undefined' && typeof module.exports !== 'undefined') {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
