// supabase/functions/dk-stop-side/stop-side-core.js
// ★止まった側の数え（RSLOG）の 確かめ部★ 2026-12-17
//   定め＝reports/daikome_rslog_A_2026-12-17.md v3（設計前 taiketsu 止め8 → naoshi 0・v3 の足し → naoshi 0）
//   ★一度きりの測り★（司さん「世に出す時は要らん物」）＝決めが済んだら RSLOG-X で 端末の送り・この関数・privacy の文を外す。
//   ★送られて来るのは 鍵6つだけ★ {v,press,kind,off,diff,ver}＝座標・時刻・町名・道筋・客の物は 無い。
//   端末の 符号 d_hash＝HMAC(関数だけが持つ鍵, device_id|日本の日付) の頭16字＝日で変わる・device_id の sha256 と当たらない。
//   試験＝tests/unit/stop-side-fn.test.js（Deno と node の 両方で 動く 字だけで 書く）

export const MAX_BATCH = 50; // 1回に 受ける 件数
export const DAY_MAX = 300; // 端末（d_hash）1日の 上限
export const OFFROAD_MAX = 200; // ★決めの 点★ 道の外の 止まりが ここまで 貯まったら 測りを 止める
export const KEEP_DAYS = 365;

export const PRESS = ['start', 'way', 'end'];
export const KIND = ['nohead', 'nomatch', 'onroad', 'offroad-L', 'offroad-R'];
export const OFF = ['<6', '6-10', '10-20', '20+'];
const KEYS = ['diff', 'kind', 'off', 'press', 'v', 'ver'];
const VER_RE = /^[\w.\-]{1,40}$/;

// 1件を 確かめる＝定めの 外は null（捨てる）
export function checkItem(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const keys = Object.keys(x).sort();
  if (keys.length !== KEYS.length || keys.some((k, i) => k !== KEYS[i])) return null;
  if (x.v !== 1) return null;
  if (!PRESS.includes(x.press) || !KIND.includes(x.kind) || !OFF.includes(x.off)) return null;
  if (typeof x.diff !== 'boolean') return null;
  if (typeof x.ver !== 'string' || !VER_RE.test(x.ver)) return null;
  // 道の上＝6m 未満・道の外＝6m 以上（食い違いは 端末の 壊れ＝捨てる）
  if (x.kind === 'onroad' && x.off !== '<6') return null;
  if ((x.kind === 'offroad-L' || x.kind === 'offroad-R') && x.off === '<6') return null;
  return { press: x.press, kind: x.kind, off: x.off, diff: x.diff, ver: x.ver };
}

// 会社の 門の 名簿＝split・trim・空は 入れない（未設定＝空の名簿＝誰も 書かない）
export function companyList(envValue) {
  return new Set(
    String(envValue || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
  );
}

// 日本の 日付 yyyy-mm-dd
export function jstDay(ms) {
  const d = new Date(ms + 9 * 60 * 60 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

export function dayMinus(day, n) {
  const t = Date.parse(day + 'T00:00:00Z') - n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

function hex(buf) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// d_hash＝HMAC-SHA256(鍵, device_id|day) の頭16字
export async function dHash(key, deviceId, day) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(deviceId + '|' + day));
  return hex(sig).slice(0, 16);
}

// 書く 物を 決める（倉庫の 数は 呼ぶ側が 数えて 渡す）
//   used＝送られた 全部（入れた＋捨てた＋断った）＝端末は その束を 消す
export function planWrite(items, countToday, offroadTotal) {
  const list = Array.isArray(items) ? items : [];
  const used = list.length;
  if (offroadTotal >= OFFROAD_MAX) return { done: true, rows: [], used, dropped: 0, refused: used };
  const ok = [];
  let dropped = 0;
  for (const x of list) {
    const r = checkItem(x);
    if (r) ok.push(r);
    else dropped++;
  }
  const room = Math.max(0, DAY_MAX - (countToday | 0));
  const rows = ok.slice(0, room);
  return { done: false, rows, used, dropped, refused: ok.length - rows.length };
}

// 読み出しの 鍵＝未設定・空・違い は 通さない（字の 長さで 早く 抜けない 比べ）
export function readKeyOk(envKey, header) {
  const a = String(envKey || '').trim();
  const b = String(header || '').trim();
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Wilson 95%
export function wilson(k, n) {
  if (!n) return null;
  const z = 1.959963984540054;
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = p + (z * z) / (2 * n);
  const half = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { lo: (mid - half) / den, hi: (mid + half) / den };
}

// ★全部の 行を 読む★（倉庫は 1回に 1000 行までしか 返さない＝limit を 大きくしても 黙って 切れる・本番前 taiketsu 止め）
//   id の 順に PAGE 行ずつ 読み、PAGE より 少ない 頁が 来たら 終わり。途中の 失敗は 失敗の まま 返す（削れた 数で 決めない）。
//   fetchPage(from, to) → { data, error }（to は 含む）。MAX_PAGES を 超えたら 失敗（終わらない 読みを しない）。
export const PAGE = 1000;
export const MAX_PAGES = 1000;
export async function readAllPages(fetchPage) {
  const rows = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await fetchPage(i * PAGE, i * PAGE + PAGE - 1);
    if (error) return { rows: null, error };
    const d = data || [];
    rows.push(...d);
    if (d.length < PAGE) return { rows, error: null };
  }
  return { rows: null, error: 'too_many_pages' };
}

// 数だけに まとめる（行・d_hash・日ごとは 返さない）
export function aggregate(rows) {
  const counts = {};
  let L = 0;
  let R = 0;
  for (const r of rows || []) {
    const k = `${r.kind}|${r.off}|${r.diff ? 1 : 0}`;
    counts[k] = (counts[k] || 0) + 1;
    if (r.kind === 'offroad-L') L++;
    if (r.kind === 'offroad-R') R++;
  }
  const n = L + R;
  return {
    total: (rows || []).length,
    counts,
    offroad: { L, R, n, p: n ? L / n : null, wilson95: wilson(L, n) },
    done: n >= OFFROAD_MAX,
  };
}
