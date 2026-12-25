// 数の 倉庫（daikome.dk_jusho_kage_kou・dk_jusho_kage・送り口の 関数）の 偽物。外へは 1通も 出さない
//   本物と 同じに 断る：鍵・profile・同じ 鍵の 行（409）・関数の 11個の 引数。知らない 宛先は 投げる
//   hen(k)＝k 番目の 呼び（{method, table, off, n}）の 返しを 差し替える（undefined なら そのまま）
export const KAGI = 'himitsu-no-ji';
export const ANON = 'anon-no-ji';
const HIKISUU =
  'p_at,p_dev,p_diff,p_msg,p_n,p_os,p_run,p_set,p_throw,p_town,p_why';
export const res = (status, body, range) =>
  new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: range ? { 'content-range': range } : {},
  });

export function kuraNise({ rows = [], kou = [], hen = () => undefined } = {}) {
  const w = { rows, kou, yobi: [] };
  w.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const h = init.headers || {};
    const method = init.method || 'GET';
    const table = u.pathname.replace('/rest/v1/', '');
    const q = u.searchParams;
    const off = Number(q.get('offset') || 0);
    const k = { method, table, off, n: w.yobi.filter((y) => y.table === table).length, w };
    w.yobi.push(k);
    const kawari = await hen(k);
    if (kawari !== undefined) return kawari;
    if (h.authorization !== `Bearer ${h.apikey}`) return res(401, '');
    if (table === 'rpc/dk_jusho_kage_ireru') {
      if (method !== 'POST' || h.apikey !== ANON || h['content-profile']) return res(401, '');
      const b = JSON.parse(init.body);
      if (Object.keys(b).sort().join() !== HIKISUU) return res(404, '');
      return res(200, w.kou.some((x) => x.set === b.p_set && x.at === b.p_at));
    }
    if (h.apikey !== KAGI) return res(401, '');
    const hyou = { dk_jusho_kage_kou: w.kou, dk_jusho_kage: w.rows }[table];
    if (!hyou) throw new Error(`知らない 宛先: ${u}`);
    if (method === 'POST' && table === 'dk_jusho_kage_kou') {
      if (h['content-profile'] !== 'daikome') return res(404, '');
      const b = JSON.parse(init.body);
      if (w.kou.some((x) => x.set === b.set && x.at === b.at)) return res(409, '');
      w.kou.push({ afure: 0, ...b });
      return res(201, '');
    }
    if (method === 'DELETE' && table === 'dk_jusho_kage_kou') {
      if (h['content-profile'] !== 'daikome') return res(404, '');
      // 渡した 条件だけで 消す（片方だけなら 本物も 多く 消える）・数の 行は 外部鍵で 一緒に 消える
      const ataru = (r) => ['set', 'at'].every((f) => !q.has(f) || `eq.${r[f]}` === q.get(f));
      w.kou = w.kou.filter((r) => !ataru(r));
      w.rows = w.rows.filter((r) => w.kou.some((x) => x.set === r.set && x.at === r.at));
      return res(204, '');
    }
    if (method !== 'GET') throw new Error(`知らない 命令: ${method} ${table}`);
    if (h['accept-profile'] !== 'daikome') return res(404, '');
    let a = hyou.slice();
    for (const f of ['set', 'at'])
      if (q.get(f)) a = a.filter((r) => `eq.${r && r[f]}` === q.get(f));
    const jun = (r) => (q.get('order') || '').split(',').map((c) => String(r[c])).join('\n');
    if (q.get('order')) a.sort((x, y) => (jun(x) < jun(y) ? -1 : jun(x) > jun(y) ? 1 : 0));
    const p = a.slice(off, off + Math.min(Number(q.get('limit') || 1000), 1000));
    return res(
      p.length < a.length ? 206 : 200,
      p,
      `${p.length ? `${off}-${off + p.length - 1}` : '*'}/${a.length}`
    );
  };
  return w;
}
export const kuraOf = (w, url = 'https://nise.example') => ({
  url,
  key: KAGI,
  anon: ANON,
  fetch: w.fetch,
});
