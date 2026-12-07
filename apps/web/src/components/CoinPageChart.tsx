import React, { useEffect, useState } from 'react';
import { fetchChartMarket } from '../services/api.js';
import { binancePair } from '../services/chartpilot.js';
import type { Timeframe } from '../types.js';
import { ChartPilotEmbed } from './ChartPilotEmbed.js';

export type CoinChartMarketResolver = (symbol: string, marketClass?: string, coinGeckoId?: string) => Promise<{ tvSymbol: string | null }>;

export type CoinChartMode = 'loading' | 'chartpilot' | 'fallback';

export interface CoinChartDexInfo {
  pairAddress: string;
  chainId: string;
  pairIsDust?: boolean;
}

/** Coin page chart: ChartPilot (with the Money Line cloud and score) when the
 * server resolves a Binance spot pair, otherwise the caller's own fallback
 * chart (DEX OHLCV / aggregated price). The TradingView widget and the
 * GeckoTerminal embed are gone; TradingView stays one click away as a link. */
export const CoinPageChart: React.FC<{
  symbol: string;
  marketClass: string;
  coinGeckoId?: string;
  timeframe: Timeframe;
  language: string;
  /** Kept for API compatibility with callers; DEX pools now use the fallback chart. */
  dex?: CoinChartDexInfo | null;
  fallbackTitle: string;
  fallbackSubtitle: string;
  fallback: React.ReactNode;
  resolver?: CoinChartMarketResolver;
}> = ({ symbol, marketClass, coinGeckoId, timeframe, fallbackTitle, fallbackSubtitle, fallback, resolver }) => {
  const [resolution, setResolution] = useState<{ mode: CoinChartMode; pair: string | null }>({ mode: 'loading', pair: null });

  useEffect(() => {
    if (marketClass !== 'crypto') {
      setResolution({ mode: 'fallback', pair: null });
      return;
    }
    let cancelled = false;
    setResolution({ mode: 'loading', pair: null });
    (resolver || fetchChartMarket)(symbol, marketClass, coinGeckoId)
      .then(result => {
        if (cancelled) return;
        const pair = binancePair(result.tvSymbol);
        setResolution(pair ? { mode: 'chartpilot', pair } : { mode: 'fallback', pair: null });
      })
      .catch(() => { if (!cancelled) setResolution({ mode: 'fallback', pair: null }); });
    return () => { cancelled = true; };
  }, [symbol, marketClass, coinGeckoId, resolver]);

  if (resolution.mode === 'chartpilot' && resolution.pair) {
    return <ChartPilotEmbed symbol={symbol} marketClass="crypto" chartSymbol={resolution.pair} timeframe={timeframe} showPriceAlerts={false}
      title={`${resolution.pair} · ${timeframe.toUpperCase()}`} heightClass="h-[420px] sm:h-[520px]" />;
  }

  return <div className="rounded-[30px] border border-white/10 bg-[var(--t-surface)] p-5 sm:p-6">
    <h2 className="font-semibold text-white">{fallbackTitle}</h2>
    <p className="mt-1 text-xs text-slate-400">{fallbackSubtitle}</p>
    {resolution.mode === 'loading'
      ? <div className="mt-4 flex h-[420px] w-full items-center justify-center rounded-2xl border border-white/5 text-xs text-slate-500">Se încarcă graficul…</div>
      : fallback}
  </div>;
};
