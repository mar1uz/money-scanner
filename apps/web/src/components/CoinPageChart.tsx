import React, { useEffect, useState } from 'react';
import { fetchChartMarket } from '../services/api.js';
import { chartPilotCryptoSource, type ChartPilotSource } from '../services/chartpilot.js';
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
 * server resolves a Binance or Coinbase market, or the primary DEX pool via
 * GeckoTerminal; the caller's own fallback chart is the last resort. The TradingView widget and the
 * GeckoTerminal embed are gone; TradingView stays one click away as a link. */
export const CoinPageChart: React.FC<{
  symbol: string;
  marketClass: string;
  coinGeckoId?: string;
  timeframe: Timeframe;
  language: string;
  /** Primary DEX pool: charted through ChartPilot's GeckoTerminal feed when no Binance/Coinbase market exists. */
  dex?: CoinChartDexInfo | null;
  onTimeframeChange?: (tf: Timeframe) => void;
  /** Reports the ChartPilot source in use (null = the caller's fallback chart). */
  onChartPilotChange?: (source: ChartPilotSource | null) => void;
  fallbackTitle: string;
  fallbackSubtitle: string;
  fallback: React.ReactNode;
  resolver?: CoinChartMarketResolver;
}> = ({ symbol, marketClass, coinGeckoId, timeframe, dex, fallbackTitle, fallbackSubtitle, fallback, resolver, onTimeframeChange, onChartPilotChange }) => {
  const [resolution, setResolution] = useState<{ mode: CoinChartMode; source: ChartPilotSource | null }>({ mode: 'loading', source: null });
  const dexKey = dex && !dex.pairIsDust ? `${dex.chainId}:${dex.pairAddress}` : '';

  useEffect(() => {
    if (marketClass !== 'crypto') {
      setResolution({ mode: 'fallback', source: null });
      return;
    }
    let cancelled = false;
    setResolution({ mode: 'loading', source: null });
    (resolver || fetchChartMarket)(symbol, marketClass, coinGeckoId)
      .then(result => {
        if (cancelled) return;
        const source = chartPilotCryptoSource(result.tvSymbol, dex);
        setResolution(source ? { mode: 'chartpilot', source } : { mode: 'fallback', source: null });
      })
      .catch(() => {
        if (cancelled) return;
        const source = chartPilotCryptoSource(null, dex);
        setResolution(source ? { mode: 'chartpilot', source } : { mode: 'fallback', source: null });
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, marketClass, coinGeckoId, resolver, dexKey]);

  useEffect(() => {
    if (resolution.mode !== 'loading') onChartPilotChange?.(resolution.source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolution.mode, resolution.source?.symbol]);

  if (resolution.mode === 'chartpilot' && resolution.source) {
    const label = resolution.source.venue === 'GeckoTerminal' ? `${symbol.toUpperCase()} · DEX` : resolution.source.symbol.replace(/^COINBASE:/, '');
    return <ChartPilotEmbed symbol={symbol} marketClass="crypto" chartSymbol={resolution.source.symbol} venue={resolution.source.venue} timeframe={timeframe}
      onTimeframeChange={onTimeframeChange} showPriceAlerts={false} title={label} heightClass="h-[420px] sm:h-[520px]" />;
  }

  return <div className="rounded-[30px] border border-white/10 bg-[var(--t-surface)] p-5 sm:p-6">
    <h2 className="font-semibold text-white">{fallbackTitle}</h2>
    <p className="mt-1 text-xs text-slate-400">{fallbackSubtitle}</p>
    {resolution.mode === 'loading'
      ? <div className="mt-4 flex h-[420px] w-full items-center justify-center rounded-2xl border border-white/5 text-xs text-slate-500">Se încarcă graficul…</div>
      : fallback}
  </div>;
};
