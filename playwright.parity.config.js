// ★端末と node の 答え合わせ（parity）の 組（J3c-b1 v11b 要件6・2026-12-20）★
//   定め＝C:/Users/zeroa/reports/daikome_j3c_b1_v11b_2026-12-20.md 要件6
//   chromium と webkit（iPhone の 中身）で、本物の DecompressionStream・crypto.subtle を 通して 置き場の 芯を 動かし、
//   300 点の 答え {ok, why, town} が node（zlib・crypto）と 1つも 違わない 事を 見る。1つ 違えば 赤
//   ★手元では 回さない（CLAUDE.md 規則10）★＝test.yml の job "parity" だけ（その 緑が jusho-ban dasu の --parity の 門）
//   ★本体の playwright.config.js は 変えない★（既定の 組に webkit を 足すと chromium の job で 落ちる）
//   置き場の 4つは 前の 段（scripts/parity-fetch.mjs）が sha を 見て parity-dl/ に 置く＝頁は localhost だけ 読む
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/parity',
  testMatch: /parity\.spec\.js$/,
  timeout: 300000,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  captureGitInfo: { commit: false, diff: false },
  use: {
    baseURL: 'http://localhost:3300',
    headless: true,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    command: 'npx http-server -p 3300 -c-1 -s',
    port: 3300,
    reuseExistingServer: false,
    timeout: 30000,
  },
});
