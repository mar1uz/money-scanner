import { test } from 'node:test';
import assert from 'node:assert/strict';
import { binancePair, chartPilotCanChart, chartPilotEmbedUrl, chartPilotMarket, CHARTPILOT_URL } from './chartpilot.js';
import { alertMarketClass } from '../components/PriceAlertControls.js';

test('ChartPilot base defaults to same-origin /chart', () => {
  assert.equal(CHARTPILOT_URL, '/chart');
});

test('embed URL carries symbol, market, scanner timeframe and Money Line studies', () => {
  const url = new URL(chartPilotEmbedUrl({ symbol: 'BTCUSDT', marketClass: 'crypto', timeframe: '4h' }), 'http://x');
  assert.equal(url.pathname, '/chart/app');
  assert.equal(url.searchParams.get('embed'), '1');
  assert.equal(url.searchParams.get('symbol'), 'BTCUSDT');
  assert.equal(url.searchParams.get('market'), 'crypto');
  assert.equal(url.searchParams.get('interval'), '4h');
  assert.equal(url.searchParams.get('studies'), 'volume,moneyline');
  const monthly = new URL(chartPilotEmbedUrl({ symbol: 'NVDA', marketClass: 'stocks', timeframe: '1m', base: 'https://scanner.example/chart' }));
  assert.equal(monthly.origin + monthly.pathname, 'https://scanner.example/chart/app');
  assert.equal(monthly.searchParams.get('market'), 'stocks');
  assert.equal(monthly.searchParams.get('interval'), '1m'); // market= tells ChartPilot the scanner's 1m is monthly
});

test('only Binance spot pairs are embedded for crypto; other venues keep the scanner chart', () => {
  assert.equal(binancePair('BINANCE:BTCUSDT'), 'BTCUSDT');
  assert.equal(binancePair('binance:ethusdc'), 'ETHUSDC');
  assert.equal(binancePair('COINBASE:BTCUSD'), null);
  assert.equal(binancePair('BYBIT:PONSUSDT'), null);
  assert.equal(binancePair(null), null);
});

test('market classes and unsupported symbols', () => {
  assert.equal(chartPilotMarket('XAU'), 'metals');
  assert.equal(chartPilotMarket('BTC'), 'crypto');
  assert.equal(chartPilotMarket('AAPL', 'stocks'), 'stocks');
  assert.equal(chartPilotCanChart('BTC.D'), false);
  assert.equal(chartPilotCanChart('US10Y'), false);
  assert.equal(chartPilotCanChart('TOTAL3'), false);
  assert.equal(chartPilotCanChart('NVDA'), true);
  assert.equal(alertMarketClass('GOLD'), 'metals');
  assert.equal(alertMarketClass('NVDA'), 'stocks');
  assert.equal(alertMarketClass('SOL'), 'crypto');
});

import { chartPilotCryptoSource, chartPilotOrigin, scannerTimeframeFromMessage } from './chartpilot.js';

test('crypto routing: Binance, then Coinbase, then the DEX pool via GeckoTerminal, else none', () => {
  assert.deepEqual(chartPilotCryptoSource('BINANCE:SOLUSDT', null), { symbol: 'SOLUSDT', venue: 'Binance' });
  assert.deepEqual(chartPilotCryptoSource('COINBASE:AEROUSD', null), { symbol: 'COINBASE:AERO-USD', venue: 'Coinbase' });
  assert.deepEqual(chartPilotCryptoSource('COINBASE:BTCUSDC', null), { symbol: 'COINBASE:BTC-USDC', venue: 'Coinbase' });
  const dex = { chainId: 'solana', pairAddress: 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE' };
  assert.deepEqual(chartPilotCryptoSource(null, dex), { symbol: 'GT:solana_Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE', venue: 'GeckoTerminal' });
  assert.deepEqual(chartPilotCryptoSource('GATE:PONSUSDT', { chainId: 'ethereum', pairAddress: '0xabc' }), { symbol: 'GT:eth_0xabc', venue: 'GeckoTerminal' });
  assert.equal(chartPilotCryptoSource('BINANCE:XUSDT.P', null), null);
  assert.equal(chartPilotCryptoSource('KRAKEN:XUSD', { chainId: 'base', pairAddress: '0x1', pairIsDust: true }), null);
  assert.equal(chartPilotCryptoSource(null, null), null);
});

test('iframe messages are validated before the timeframe bar follows them', () => {
  assert.equal(scannerTimeframeFromMessage({ type: 'chartpilot:interval', interval: '8h' }), '8h');
  assert.equal(scannerTimeframeFromMessage({ type: 'chartpilot:interval', interval: '1m' }), '1m');
  assert.equal(scannerTimeframeFromMessage({ type: 'chartpilot:interval', interval: null }), null);
  assert.equal(scannerTimeframeFromMessage({ type: 'chartpilot:interval', interval: '15m' }), null);
  assert.equal(scannerTimeframeFromMessage({ type: 'other', interval: '4h' }), null);
  assert.equal(scannerTimeframeFromMessage('4h'), null);
  assert.equal(chartPilotOrigin('/chart', 'https://scanner.relayhub.no/?asset=BTC'), 'https://scanner.relayhub.no');
  assert.equal(chartPilotOrigin('https://charts.example/chart', 'https://scanner.relayhub.no/'), 'https://charts.example');
});
