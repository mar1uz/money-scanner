import React, { useState } from 'react';
import type { ChartPilotSource } from '../services/chartpilot.js';
import { ArrowLeft, ExternalLink, RefreshCw, Info } from 'lucide-react';
import type { AssetDetailResponse } from '../types.js';
import type { Candle, Timeframe } from '../types.js';
import { useLanguage } from '../i18n.js';
import { BusinessQualityAssetCard } from './BusinessQualityAssetCard.js';
import { AssetExternalLinks } from './AssetExternalLinks.js';
import { NarrativeTag } from './NarrativeTag.js';
import { CoinPageChart, type CoinChartMarketResolver } from './CoinPageChart.js';
import { useCryptoFundamentals } from '../services/crypto-fundamentals.js';

const money = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
  ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 7 }).format(value)
  : '—';
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
  ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value) : '—';

export const DexCandlestickChart: React.FC<{ candles: Candle[]; symbol: string }> = ({ candles, symbol }) => {
  const visible = candles.filter(c => [c.open, c.high, c.low, c.close, c.timestamp].every(Number.isFinite)).slice(-180);
  if (!visible.length) return null;
  // Outlier-robust domain (Marius, 2026-09-22): low-liquidity GeckoTerminal
  // pairs carry bad ticks (STONK: a $0.00001 wick on a $0.35 asset) that
  // squash every real candle into an invisible flat line. The domain is
  // anchored on the median close: candles within a 25x band set the scale,
  // extreme ticks are still drawn but clipped instead of setting it.
  const sortedCloses = visible.map(c => c.close).sort((a, b) => a - b);
  const medianClose = sortedCloses[Math.floor(sortedCloses.length / 2)] || 0;
  const sane = medianClose > 0 ? visible.filter(c => c.low >= medianClose / 25 && c.high <= medianClose * 25) : visible;
  const domainSource = sane.length >= Math.max(3, Math.ceil(visible.length * 0.6)) ? sane : visible;
  const min = Math.min(...domainSource.map(c => c.low));
  const max = Math.max(...domainSource.map(c => c.high));
  const range = max - min || Math.max(max * 0.01, 1e-12);
  const y = (price: number) => 245 - ((price - min) / range) * 225;
  const step = 800 / visible.length;
  const width = Math.max(1.2, Math.min(7, step * 0.62));
  return <>
    <div className="mt-4 flex justify-between text-xs text-slate-400"><span>Min. {money(min)}</span><span>Max. {money(max)}</span></div>
    <svg viewBox="0 0 800 260" className="mt-2 w-full" role="img" aria-label={`Grafic OHLCV DEX ${symbol}`}>
      {[20, 76, 132, 188, 244].map(line => <line key={line} x1="0" x2="800" y1={line} y2={line} stroke="rgba(148,163,184,.12)" />)}
      {visible.map((candle, index) => {
        const x = (index + 0.5) * step;
        const up = candle.close >= candle.open;
        const color = up ? '#57DFA5' : '#FF8AA5';
        const top = Math.min(y(candle.open), y(candle.close));
        const bodyHeight = Math.max(1.5, Math.abs(y(candle.open) - y(candle.close)));
        return <g key={candle.timestamp}>
          <title>{`${new Date(candle.timestamp).toLocaleString('ro-RO')} · O ${candle.open} H ${candle.high} L ${candle.low} C ${candle.close} · Vol ${candle.volume}`}</title>
          <line x1={x} x2={x} y1={y(candle.high)} y2={y(candle.low)} stroke={color} strokeWidth="1" />
          <rect x={x - width / 2} y={top} width={width} height={bodyHeight} fill={color} rx="0.6" />
        </g>;
      })}
    </svg>
    <div className="flex justify-between text-xs text-slate-400"><span>{new Date(visible[0].timestamp).toLocaleDateString('ro-RO')}</span><span>{new Date(visible[visible.length - 1].timestamp).toLocaleString('ro-RO')}</span></div>
  </>;
};

export const CryptoMarketOnlyView: React.FC<{
  data: AssetDetailResponse; timeframe: Timeframe; onBack: () => void; onRefresh: () => void; loading?: boolean;
  onTimeframeChange?: (tf: Timeframe) => void;
  chartResolver?: CoinChartMarketResolver;
  onChartPilotChange?: (source: ChartPilotSource | null) => void;
}> = ({ data, timeframe, onBack, onRefresh, loading, onTimeframeChange, chartResolver, onChartPilotChange }) => {
  // ChartPilot draws Money Line from its own feed; the 'unavailable' note only applies to the fallback chart.
  const [chartPilot, setChartPilot] = useState<ChartPilotSource | null>(null);
  const { info, quote } = data;
  const { language } = useLanguage();
  const cryptoFundamentals = useCryptoFundamentals();
  const dex = data.dexMarket;
  const sourceUrl = info.coinGeckoId
    ? `https://www.coingecko.com/en/coins/${encodeURIComponent(info.coinGeckoId)}`
    : `https://coinpaprika.com/coin/${encodeURIComponent(info.coinPaprikaId)}/`;
  const prices = (data.priceHistory || []).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] > 0);
  const low = prices.length ? Math.min(...prices.map(p => p[1])) : 0;
  const high = prices.length ? Math.max(...prices.map(p => p[1])) : 0;
  const start = prices[0]?.[0] || 0;
  const end = prices[prices.length - 1]?.[0] || 0;
  const points = prices.map(([time, price]) => `${10 + (time - start) / (end - start || 1) * 780},${high === low ? 130 : 240 - (price - low) / (high - low) * 220}`).join(' ');
  const change = typeof quote.change24h === 'number' && Number.isFinite(quote.change24h) ? quote.change24h : null;
  const minCandles = timeframe === '1w' ? 15 : (timeframe === '1d' ? 30 : 210);
  // Sparse DEX series (Marius, 2026-09-22): under 15 usable candles the
  // "chart" is unreadable, so fall back to the aggregated price line.
  const dexCandleCount = (dex?.candles || []).filter(candle => [candle.open, candle.high, candle.low, candle.close, candle.timestamp].every(Number.isFinite)).length;
  const showDexCandles = dexCandleCount >= 15;

  return <section className="space-y-5" aria-label={`Date de piață ${info.name}`}>
    <div className="space-y-2.5">
      {/* Row 1: identity + refresh (Marius, 2026-09-23: one job per row, nothing collides) */}
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="shrink-0 rounded-xl border border-white/10 p-2.5 text-slate-300" aria-label="Înapoi"><ArrowLeft className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold text-white">{info.name} <span className="text-slate-400">${info.symbol}</span></h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-400">
            <span>Crypto · {quote.source}{info.rank > 0 ? ` · #${info.rank}` : ''}</span>
            <NarrativeTag narrative={data.businessQuality?.asset?.narrative || cryptoFundamentals.get(String(info.symbol).toUpperCase())?.narrative} />
          </p>
        </div>
        <button onClick={onRefresh} disabled={loading} className="shrink-0 rounded-xl border border-white/10 p-2.5 text-cyan-300" aria-label="Reîncarcă datele"><RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} /></button>
      </div>
      {/* Row 2: timeframe segmented control, full width, equal tap targets */}
      {onTimeframeChange && (
        <div className="flex w-full items-center rounded-xl border border-white/[0.06] bg-white/[0.03] p-1" role="tablist" aria-label="Interval grafic">
          {(['1h', '4h', '8h', '1d', '1w'] as Timeframe[]).map((tf) => (
            <button
              key={tf}
              type="button"
              role="tab"
              aria-selected={timeframe === tf}
              onClick={() => onTimeframeChange(tf)}
              className={`min-w-0 flex-1 rounded-lg px-2 py-1.5 text-[11px] font-mono transition-all ${
                timeframe === tf
                  ? 'bg-cyan-500/15 text-cyan-300 font-bold'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              {tf.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {/* Row 3: external actions, one fixed 3-button strip */}
      <AssetExternalLinks layout="strip" showNarrative={false} symbol={info.symbol} marketClass="crypto" coinGeckoId={info.coinGeckoId} coinPaprikaId={info.coinPaprikaId} protocolSlugs={data.businessQuality?.asset?.protocolSlugs} contractAddress={dex?.contractAddress} narrative={data.businessQuality?.asset?.narrative || cryptoFundamentals.get(String(info.symbol).toUpperCase())?.narrative} language={language} />
    </div>
    <div className="rounded-[30px] border border-white/10 bg-[var(--t-surface)] p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="text-3xl font-bold text-white">{money(quote.price)}</span>
        <span className={change !== null && change >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
          {change === null ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`} <span className="text-xs text-slate-400">24h</span>
        </span>
        {data.activeSignal && (
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold border ${
            data.activeSignal.tier.toLowerCase().includes('bullish')
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : data.activeSignal.tier.toLowerCase().includes('bearish')
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                : 'border-slate-500/30 bg-slate-500/10 text-slate-300'
          }`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            Money Line: {data.activeSignal.tier} {data.activeSignal.score > 0 ? `+${data.activeSignal.score.toFixed(1)}` : data.activeSignal.score.toFixed(1)}
          </span>
        )}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[['Capitalizare', info.marketCap], ['Volum 24h (USD)', quote.volume24h], ['Maxim 24h', quote.high24h], ['Minim 24h', quote.low24h]].map(([label, value]) =>
          <div key={String(label)}><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 break-words font-mono text-sm text-white">{money(value)}</dd></div>)}
      </dl>
      <p className={`mt-5 text-xs ${quote.isStale ? 'text-amber-300' : 'text-slate-400'}`}>
        {quote.isStale ? 'Date întârziate · ' : ''}Actualizare {quote.source}: {new Date(quote.timestamp).toLocaleString('ro-RO')}
      </p>
    </div>
    {dex?.pairIsDust && <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.05] p-4 text-xs leading-relaxed text-amber-100/90">
      Lichiditatea DEX pentru {info.symbol} este neglijabilă — volumul real se tranzacționează pe CEX sau alte piețe neacoperite de DEX Screener. Graficul folosește prețuri agregate CoinGecko.
    </div>}
    <CoinPageChart
      symbol={info.symbol}
      marketClass="crypto"
      coinGeckoId={info.coinGeckoId}
      timeframe={timeframe}
      language={language}
      resolver={chartResolver}
      onTimeframeChange={onTimeframeChange}
      onChartPilotChange={source => { setChartPilot(source); onChartPilotChange?.(source); }}
      dex={dex ? { pairAddress: dex.pairAddress, chainId: dex.chainId, pairIsDust: dex.pairIsDust } : null}
      fallbackTitle={showDexCandles
        ? (dex!.candleSource === 'CoinGecko' ? `Grafic preț agregat · ${timeframe.toUpperCase()}` : `Grafic OHLCV DEX · ${timeframe.toUpperCase()}`)
        : 'Istoric de preț · ultimele 30 de zile disponibile'}
      fallbackSubtitle={showDexCandles
        ? (dex!.candleSource === 'CoinGecko'
          ? 'Lumânări construite din prețuri agregate CoinGecko (toate piețele, inclusiv CEX). Ultima lumânare poate fi încă deschisă.'
          : `Lumânări reale USD din pool-ul selectat de DEX Screener, furnizate de ${dex!.candleSource}. Ultima lumânare poate fi încă deschisă.`)
        : `Prețuri USD raportate de ${quote.source}; puncte de preț, nu lumânări OHLCV.`}
      fallback={showDexCandles ? <DexCandlestickChart candles={dex!.candles || []} symbol={info.symbol} /> : prices.length > 1 ? <>
        <div className="mt-4 flex justify-between text-xs text-slate-400"><span>Min. {money(low)}</span><span>Max. {money(high)}</span></div>
        <svg viewBox="0 0 800 260" className="mt-2 w-full" role="img" aria-label={`Istoric de preț ${info.name}`}><polyline points={points} fill="none" stroke="#CDEE7F" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></svg>
        <div className="flex justify-between text-xs text-slate-400"><span>{new Date(start).toLocaleDateString('ro-RO')}</span><span>{new Date(end).toLocaleString('ro-RO')}</span></div>
      </> : <p className="py-10 text-sm text-slate-400">Istoricul de preț nu este disponibil momentan de la furnizor. Cotația de mai sus rămâne disponibilă.</p>}
    />
    {dex && !dex.pairIsDust && <div className="rounded-[30px] border border-fuchsia-500/20 bg-fuchsia-500/[0.04] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-white">Piața DEX principală</h2><p className="mt-1 text-xs text-slate-400">Pereche selectată după lichiditatea USD raportată de DEX Screener.</p></div>
        <a href={dex.dexUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/25 px-3 py-1.5 text-xs text-fuchsia-200">DEX Screener <ExternalLink className="h-3.5 w-3.5" /></a></div>
      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[['Lichiditate', money(dex.liquidityUsd)], ['Volum DEX 24h', money(dex.volume.h24)], ['FDV', money(dex.fdvUsd)], ['Tranzacții 24h', dex.transactions24h ? `${number(dex.transactions24h.buys)} buy / ${number(dex.transactions24h.sells)} sell` : '—'],
          ['Rețea', dex.chainId], ['DEX', dex.dexId], ['Pereche', `${info.symbol}/${dex.quoteSymbol || '—'}`], ['Variație DEX 1h', dex.priceChange.h1 === null ? '—' : `${dex.priceChange.h1 >= 0 ? '+' : ''}${dex.priceChange.h1.toFixed(2)}%`]].map(([label, value]) =>
          <div key={String(label)}><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 break-words font-mono text-sm text-white">{value}</dd></div>)}
      </dl>
      <p className="mt-4 truncate font-mono text-[10px] text-slate-500" title={dex.contractAddress}>Contract: {dex.contractAddress}</p>
    </div>}
    {(data.activeSignal || !chartPilot) && <div className={`flex gap-3 rounded-xl border p-4 text-sm ${data.activeSignal ? 'border-cyan-500/20 bg-cyan-500/5 text-cyan-100' : 'border-amber-500/20 bg-amber-500/5 text-amber-100'}`}><Info className="mt-0.5 h-5 w-5 shrink-0" /><p>{data.activeSignal
      ? `Money Line ${timeframe.toUpperCase()} calculat din ${data.candles.filter(c => c.isClosed).length} lumânări DEX închise: ${data.activeSignal.tier}, scor ${data.activeSignal.score}.`
      : dex?.candles?.length
        ? `Graficul DEX este disponibil, dar Money Line necesită minimum ${minCandles} lumânări închise. Sunt disponibile ${data.candles.filter(c => c.isClosed).length} pentru ${timeframe.toUpperCase()}; nu afișăm un semnal incomplet.`
        : 'Money Line indisponibil: nu avem lumânări OHLCV verificate. Nu calculăm semnale sau flipuri din simple puncte de preț.'}</p></div>}
    {data.businessQuality && <BusinessQualityAssetCard businessQuality={data.businessQuality} language={language} />}
    <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-cyan-300">Deschide {info.name} pe {quote.source}<ExternalLink className="h-4 w-4" /></a>
  </section>;
};