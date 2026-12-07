import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
it('both More menus protect trigger and menu but dismiss outside pointers and Escape', () => {
  const sidebar = read('./Sidebar.tsx'); const asset = read('./AssetDeepDiveView.tsx');
  assert.match(sidebar, /useOutsideDismiss\(moreOpen/); assert.match(asset, /useOutsideDismiss\(linksOpen/);
  const hook = read('../hooks/useOutsideDismiss.ts');
  assert.match(hook, /addEventListener\('pointerdown', pointer, true\)/);
  assert.match(hook, /event\.key === 'Escape'/); assert.match(hook, /composedPath/);
  assert.match(hook, /removeEventListener\('pointerdown', pointer, true\)/);
});
it('Pine remains accessible in the asset More menu, TradingView is an external link next to the ChartPilot chart', () => {
  const asset = read('./AssetDeepDiveView.tsx'); const chart = read('./InteractiveChart.tsx'); const embed = read('./ChartPilotEmbed.tsx');
  assert.match(asset, /setChartTab\('pinescript'\); setLinksOpen\(false\)/);
  assert.match(chart, /Pine Script v6/);
  assert.match(asset, /<MoneyLinePinePanel \/>/);
  assert.match(asset, /<AssetChart\b/);
  assert.doesNotMatch(asset, /setChartTab\('tv_embed'\)/);
  assert.match(asset, /href=\{tradingViewUrl\(symbol, resolvedMarketClass\)\}/);
  // the chart surface: ChartPilot iframe + "Deschide în TradingView" link, no TradingView/GeckoTerminal embeds
  assert.match(embed, /<iframe/);
  assert.match(embed, /href=\{tradingViewUrl\(symbol, marketClass\)\}/);
  assert.match(embed, /Deschide în TradingView/);
  for (const file of ['./InteractiveChart.tsx', './CoinPageChart.tsx', './ChartPilotEmbed.tsx']) {
    const src = read(file);
    assert.doesNotMatch(src, /TradingView\.widget|s3\.tradingview\.com\/tv\.js|geckoterminal\.com/, file);
  }
});
it('Telegram price alerts live in their own component, used by both the embed and the native chart', () => {
  const alerts = read('./PriceAlertControls.tsx');
  assert.match(alerts, /createPriceAlert\(symbol, market, parsed, priceAlertDirection\)/);
  assert.match(read('./ChartPilotEmbed.tsx'), /<PriceAlertControls /);
  assert.match(read('./InteractiveChart.tsx'), /<PriceAlertControls /);
});
