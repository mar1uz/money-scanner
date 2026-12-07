import React, { useEffect, useState } from 'react';
import type { Candle, Timeframe } from '../types.js';
import { fetchChartMarket } from '../services/api.js';
import { binancePair, chartPilotCanChart, chartPilotMarket } from '../services/chartpilot.js';
import { ChartPilotEmbed } from './ChartPilotEmbed.js';
import { InteractiveChart } from './InteractiveChart.js';

export interface AssetChartProps {
  candles: Candle[];
  symbol: string;
  marketClass?: string;
  assetQuoteCurrency?: string;
  coinGeckoId?: string;
  coinGeckoUrl?: string;
  timeframe: Timeframe;
  onTimeframeChange?: (tf: Timeframe) => void;
  onLoadMoreHistory?: () => void | Promise<void>;
  isLoadingHistory?: boolean;
  hasMoreHistory?: boolean;
  /** Show ChartPilotEmbed's own timeframe picker (the deep-dive header already has one). */
  embedTimeframePicker?: boolean;
  resolver?: (symbol: string, marketClass?: string, coinGeckoId?: string) => Promise<{ tvSymbol: string | null }>;
}

type Target = { mode: 'loading' } | { mode: 'chartpilot'; chartSymbol: string } | { mode: 'native' };

/** Asset chart: ChartPilot for stocks/metals and verified Binance crypto pairs, the
 * scanner's own Money Line chart for everything ChartPilot has no feed for
 * (DEX-only coins, dominance, yields). */
export const AssetChart: React.FC<AssetChartProps> = ({ resolver, embedTimeframePicker = false, ...props }) => {
  const { symbol, marketClass, coinGeckoId } = props;
  const market = chartPilotMarket(symbol, marketClass);
  const [target, setTarget] = useState<Target>({ mode: 'loading' });

  useEffect(() => {
    if (!chartPilotCanChart(symbol)) { setTarget({ mode: 'native' }); return; }
    if (market !== 'crypto') { setTarget({ mode: 'chartpilot', chartSymbol: symbol }); return; }
    let cancelled = false;
    setTarget({ mode: 'loading' });
    (resolver || fetchChartMarket)(symbol, 'crypto', coinGeckoId)
      .then(result => {
        if (cancelled) return;
        const pair = binancePair(result.tvSymbol);
        setTarget(pair ? { mode: 'chartpilot', chartSymbol: pair } : { mode: 'native' });
      })
      .catch(() => { if (!cancelled) setTarget({ mode: 'native' }); });
    return () => { cancelled = true; };
  }, [symbol, market, coinGeckoId, resolver]);

  if (target.mode === 'chartpilot') {
    return <ChartPilotEmbed symbol={symbol} marketClass={marketClass} chartSymbol={target.chartSymbol} timeframe={props.timeframe}
      onTimeframeChange={embedTimeframePicker ? props.onTimeframeChange : undefined} coinGeckoUrl={props.coinGeckoUrl} />;
  }
  if (target.mode === 'loading') {
    return <div className="flex h-[480px] sm:h-[620px] w-full items-center justify-center rounded-[30px] border border-background-border bg-background-surface/90 text-xs font-mono text-slate-500">…</div>;
  }
  return <InteractiveChart {...props} />;
};
