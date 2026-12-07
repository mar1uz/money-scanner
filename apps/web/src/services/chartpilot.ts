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
