#!/usr/bin/env node
// tools/stop-side-yomi.js
// ★止まった側の数え（RSLOG）を 読む★ 2026-12-17（定め＝reports/daikome_rslog_A_2026-12-17.md v3 要件4）
//   コンサルが 週1で 見る。返るのは kind×off×diff の 数・p＝L/(L+R)・Wilson 95% だけ（行・d_hash・日ごとは 返らない）。
//   ★service_role は 使わない★ 読み出しの 鍵は 環境変数 STOPSIDE_READ_KEY で 渡す（画面・repo に 書かない）。
//   向き先は js/dk-config.js（この repo の 倉庫）。
//   使い方: STOPSIDE_READ_KEY=… node tools/stop-side-yomi.js
//   切り替えの 決め（別の件）＝道の外 200 以上で 下限が 0.69 を 超えた 時だけ。
/* eslint-env node */
/* eslint-disable no-console */
'use strict';
const fs = require('fs');
const path = require('path');

async function main() {
  const key = (process.env.STOPSIDE_READ_KEY || '').trim();
  if (!key) throw new Error('STOPSIDE_READ_KEY が 無い');
  const cfg = fs.readFileSync(path.join(__dirname, '..', 'js', 'dk-config.js'), 'utf8');
  const url = (cfg.match(/SB_URL = '(https:\/\/[a-z0-9]+\.supabase\.co)'/) || [])[1];
  const anon = (cfg.match(/ANON_KEY =\s*'([^']+)'/) || [])[1];
  if (!url || !anon) throw new Error('js/dk-config.js から 向き先が 読めない');
  const res = await fetch(url + '/functions/v1/dk-stop-side?yomi=1', {
    headers: { apikey: anon, Authorization: 'Bearer ' + anon, 'x-stopside-read': key },
  });
  const j = await res.json();
  if (!res.ok || !j.ok) throw new Error(res.status + ' ' + JSON.stringify(j));
  const o = j.offroad;
  console.log(`向き先 ${url.replace(/^https:\/\/|\.supabase\.co$/g, '')}  全 ${j.total} 件`);
  Object.keys(j.counts)
    .sort()
    .forEach((k) => console.log('  ' + k.padEnd(24) + j.counts[k]));
  const w = o.wilson95;
  console.log(
    `道の外 L=${o.L} R=${o.R} n=${o.n}  p=${o.p == null ? '-' : o.p.toFixed(3)}  ` +
      `95%=${w ? w.lo.toFixed(3) + '〜' + w.hi.toFixed(3) : '-'}  ${j.done ? '★200 着いた（測り 止め）★' : ''}`
  );
  const kime = o.n >= 200 && w && w.lo > 0.69;
  console.log('YOMI RESULT: ' + (kime ? '切り替えの 決めに 着いた' : '決めに まだ 着かない'));
}

main().catch((e) => {
  console.error('NG: ' + e.message);
  process.exitCode = 1;
});
