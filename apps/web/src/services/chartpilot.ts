// ChartPilot (github.com/mar1uz/chartpilot) renders the scanner's charts in an
// iframe. Same-origin under /chart in production (Caddy), configurable with
// VITE_CHARTPILOT_URL for local dev or a separate host.
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

export const CHARTPILOT_URL = (env?.VITE_CHARTPILOT_URL || '/chart').replace(/\/+$/, '');

export type ChartPilotMarket = 'crypto' | 'stocks' | 'metals';

const DOMINANCE_OR_RATIO = /^(BTC|ETH|USDT|USDC)\.D$|^US(02|05|10|30)Y$|^TOTAL/i;

/** Scanner market class → ChartPilot `market=` param (also flags a scanner link, so '1m' = monthly). */
export function chartPilotMarket(symbol: string, marketClass?: string): ChartPilotMarket {
  if (marketClass === 'stocks' || marketClass === 'metals' || marketClass === 'crypto') return marketClass;
  return /^(XAU|XAG|GOLD|SILVER|PLATINUM|PALLADIUM|COPPER)$/i.test(symbol) ? 'metals' : 'crypto';
}

/** Symbols ChartPilot has no feed for (dominance, yields, TOTAL caps) keep the scanner's native chart. */
export function chartPilotCanChart(symbol: string): boolean {
  return Boolean(symbol) && !DOMINANCE_OR_RATIO.test(symbol.trim());
}

/** "BINANCE:BTCUSDT" (server chart-market resolver) → "BTCUSDT"; null for any other venue. */
export function binancePair(tvSymbol: string | null | undefined): string | null {
  const m = /^BINANCE:([A-Z0-9]{2,30})$/i.exec((tvSymbol || '').trim());
  return m ? m[1].toUpperCase() : null;
}

export interface ChartPilotEmbedOptions {
  /** Raw scanner symbol (BTC, NVDA, XAU) or an exact Binance pair (BTCUSDT). */
  symbol: string;
  marketClass?: string;
  /** Scanner timeframe: 1h, 4h, 8h, 1d, 1w, 1m (= monthly). */
  timeframe: string;
  studies?: string;
  base?: string;
}

export function chartPilotEmbedUrl({ symbol, marketClass, timeframe, studies = 'volume,moneyline', base = CHARTPILOT_URL }: ChartPilotEmbedOptions): string {
  const params = new URLSearchParams({ embed: '1', symbol: symbol.trim(), market: chartPilotMarket(symbol, marketClass), interval: timeframe, studies });
  return `${base}/app?${params.toString()}`;
}

// DexScreener chain ids that GeckoTerminal names differently.
const GECKO_NETWORK_ALIAS: Record<string, string> = {
  ethereum: 'eth',
  polygon: 'polygon_pos',
  avalanche: 'avax',
  cronos: 'cro',
  fantom: 'ftm',
  klaytn: 'klay-token',
  hyperliquid: 'hyperevm'
};

export interface ChartPilotDex {
  pairAddress: string;
  chainId: string;
  pairIsDust?: boolean;
}

export interface ChartPilotSource {
  /** ChartPilot symbol: BTCUSDT, COINBASE:AERO-USD or GT:<network>_<pool>. */
  symbol: string;
  venue: 'Binance' | 'Coinbase' | 'GeckoTerminal';
}

/** Best ChartPilot feed for a crypto asset: the server-resolved Binance or
 * Coinbase market, else the primary DEX pool via GeckoTerminal; null when no
 * source ChartPilot can read exists (the scanner's own chart is the last resort). */
export function chartPilotCryptoSource(tvSymbol: string | null | undefined, dex?: ChartPilotDex | null): ChartPilotSource | null {
  const pair = binancePair(tvSymbol);
  if (pair) return { symbol: pair, venue: 'Binance' };
  const cb = /^COINBASE:([A-Z0-9]{1,20}?)(USDC|USDT|USD|EUR|GBP)$/.exec((tvSymbol || '').trim().toUpperCase());
  if (cb) return { symbol: `COINBASE:${cb[1]}-${cb[2]}`, venue: 'Coinbase' };
  if (dex && !dex.pairIsDust && dex.pairAddress && dex.chainId) {
    const network = GECKO_NETWORK_ALIAS[dex.chainId] || dex.chainId;
    return { symbol: `GT:${network}_${dex.pairAddress}`, venue: 'GeckoTerminal' };
  }
  return null;
}

// ---- iframe ↔ host timeframe bridge (mirrors chartpilot/src/lib/embedBridge.ts) ----
export const MSG_INTERVAL = 'chartpilot:interval';
export const MSG_SET_INTERVAL = 'chartpilot:set-interval';

/** Origin ChartPilot runs on (same origin for the default '/chart'). */
export function chartPilotOrigin(base = CHARTPILOT_URL, here = typeof window !== 'undefined' ? window.location.href : 'http://localhost/'): string {
  try { return new URL(base, here).origin; } catch { return ''; }
}

const SCANNER_TFS = ['1h', '4h', '8h', '1d', '1w', '1m'];
/** Validates an interval message from the iframe; returns the scanner timeframe or null. */
export function scannerTimeframeFromMessage(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { type?: unknown; interval?: unknown };
  if (d.type !== MSG_INTERVAL || typeof d.interval !== 'string') return null;
  return SCANNER_TFS.includes(d.interval) ? d.interval : null;
}
