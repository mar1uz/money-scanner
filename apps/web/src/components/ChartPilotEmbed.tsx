import React from 'react';
import { BarChart2, ExternalLink, Zap } from 'lucide-react';
import { useLanguage } from '../i18n.js';
import type { Timeframe } from '../types.js';
import { tradingViewUrl } from './AssetExternalLinks.js';
import { PriceAlertControls } from './PriceAlertControls.js';
import { chartPilotEmbedUrl } from '../services/chartpilot.js';

const TIMEFRAMES: Timeframe[] = ['1h', '4h', '8h', '1d', '1w', '1m'];

export interface ChartPilotEmbedProps {
  /** Scanner symbol: drives the TradingView link and Telegram price alerts. */
  symbol: string;
  marketClass?: string;
  /** What ChartPilot should chart (e.g. the verified Binance pair BTCUSDT); defaults to `symbol`. */
  chartSymbol?: string;
  timeframe: string;
  onTimeframeChange?: (tf: Timeframe) => void;
  coinGeckoUrl?: string;
  /** Hide the price-alert row (e.g. when the page already shows it). */
  showPriceAlerts?: boolean;
  heightClass?: string;
  title?: string;
}

/** The scanner's chart surface: ChartPilot (candles + Money Line cloud + ML score) in an iframe. */
export const ChartPilotEmbed: React.FC<ChartPilotEmbedProps> = ({
  symbol,
  marketClass,
  chartSymbol,
  timeframe,
  onTimeframeChange,
  coinGeckoUrl,
  showPriceAlerts = true,
  heightClass = 'h-[480px] sm:h-[620px]',
  title
}) => {
  const { language } = useLanguage();
  const src = chartPilotEmbedUrl({ symbol: chartSymbol || symbol, marketClass, timeframe });
  return (
    <div className="w-full bg-background-surface/90 rounded-[30px] p-4 border border-background-border shadow-2xl space-y-3" data-testid="chartpilot-embed">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono">
          <Zap className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-bold text-slate-100">{title || `${chartSymbol || symbol}`}</span>
          <span className="text-slate-400">· ChartPilot · Money Line</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onTimeframeChange && (
            <div className="flex items-center bg-background-card/90 border border-background-border rounded-xl p-0.5">
              {TIMEFRAMES.map(tf => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onTimeframeChange(tf)}
                  className={`px-2 py-1 text-[11px] font-mono rounded-lg transition-all ${timeframe === tf ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-slate-400 hover:text-slate-200'}`}
                >
                  {tf === '1m' ? '1M' : tf.toUpperCase()}
                </button>
              ))}
            </div>
          )}
          {coinGeckoUrl && (
            <a href={coinGeckoUrl} target="_blank" rel="noopener noreferrer" className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-background-border text-slate-300 hover:text-white">
              <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
              <span>CoinGecko</span>
            </a>
          )}
          <a
            href={tradingViewUrl(symbol, marketClass)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-blue-500/30 bg-blue-500/10 text-blue-200 hover:text-white"
            title={language === 'ro' ? 'Deschide graficul pe TradingView' : 'Open the chart on TradingView'}
          >
            <BarChart2 className="w-3.5 h-3.5 text-blue-400" />
            <span>{language === 'ro' ? 'Deschide în TradingView' : 'Open in TradingView'}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
      {showPriceAlerts && <PriceAlertControls symbol={symbol} marketClass={marketClass} />}
      <iframe
        key={src}
        src={src}
        title={`ChartPilot ${chartSymbol || symbol} ${timeframe}`}
        className={`w-full ${heightClass} rounded-2xl border border-white/5 bg-[#0b0e14]`}
        allow="clipboard-write; fullscreen"
        loading="lazy"
      />
    </div>
  );
};
