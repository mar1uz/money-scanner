import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { macroRouter } from './macro-routes.js';

const csv = 'observation_date,DGS10\n2020-01-02,1.88\n2024-01-02,3.95\n2026-12-01,4.1\n2026-12-02,.\n';

async function withServer<T>(run: (base: string) => Promise<T>): Promise<T> {
  const app = express(); app.use('/api', macroRouter);
  const server = app.listen(0);
  try { return await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api`); } finally { server.close(); }
}

test('macro series history: validates ids and returns trimmed numeric points', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => String(input).includes('fredgraph.csv') ? new Response(csv) : realFetch(input, init)) as typeof fetch;
  try {
    await withServer(async base => {
      assert.equal((await fetch(`${base}/macro/series`)).status, 400);
      assert.equal((await fetch(`${base}/macro/series?ids=NOPE`)).status, 400);
      const ok = await fetch(`${base}/macro/series?ids=dgs10&years=2`);
      assert.equal(ok.status, 200);
      const body = await ok.json() as { series: Record<string, { points: { t: string; v: number }[]; unit: string }> };
      assert.deepEqual(body.series.DGS10.points.map(p => p.t), ['2026-12-01']);
      assert.equal(body.series.DGS10.unit, '%');
      const wide = await (await fetch(`${base}/macro/series?ids=DGS10&years=5`)).json() as typeof body;
      assert.deepEqual(wide.series.DGS10.points.map(p => p.v), [3.95, 4.1]);
    });
  } finally { globalThis.fetch = realFetch; }
});

import { yearAgoValue } from './macro-routes.js';

test('yearAgoValue: finds the observation a year earlier, never a neighbouring month', () => {
  const pts = [{ observationDate: '2025-09-01', value: 100 }, { observationDate: '2025-11-01', value: 102 }, { observationDate: '2026-10-01', value: 105 }];
  assert.equal(yearAgoValue(pts, '2026-11-01'), 102);
  // 2025-10-01 is missing (FRED gap): no value rather than the 13-month-old September one
  assert.equal(yearAgoValue(pts, '2026-10-01'), undefined);
});

test('blank FRED cells are skipped, not read as zero', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => String(input).includes('fredgraph.csv') ? new Response('observation_date,CPIAUCSL\n2026-08-01,334.1\n2026-09-01,\n2026-10-01,337.4\n') : realFetch(input, init)) as typeof fetch;
  try {
    await withServer(async base => {
      const body = await (await fetch(`${base}/macro/series?ids=CPIAUCSL&years=1`)).json() as { series: Record<string, { points: { t: string; v: number }[] }> };
      assert.deepEqual(body.series.CPIAUCSL.points.map(p => p.t), ['2026-08-01', '2026-10-01']);
    });
  } finally { globalThis.fetch = realFetch; }
});
