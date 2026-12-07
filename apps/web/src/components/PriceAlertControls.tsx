import React, { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { useLanguage } from '../i18n.js';
import { fetchPriceAlerts, createPriceAlert, deletePriceAlert, type PriceAlertRule } from '../services/api.js';

const METALS = ['XAU', 'XAG', 'GOLD', 'SILVER', 'PLATINUM', 'PALLADIUM', 'COPPER'];
const STOCK_OR_METAL = ['SPACEX', 'NVDA', 'TSLA', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'PLTR', 'AMD', 'MSTR', 'COIN', 'SPY', 'QQQ', 'XAU', 'XAG', 'OIL', 'COPPER', 'DXY', 'DYXY', 'VIX', 'EURUSD', 'GBPUSD', 'USDJPY', 'BRENT', 'NATGAS', 'SILVER', 'GOLD', 'PLATINUM', 'PALLADIUM', 'JPM', 'V', 'MA', 'LLY', 'XOM', 'BA'];

/** Same market-class normalisation the chart used before the alert controls moved out of it. */
export function alertMarketClass(symbol: string, marketClass?: string): 'crypto' | 'stocks' | 'metals' {
  if (marketClass === 'stocks' || marketClass === 'metals' || marketClass === 'crypto') return marketClass;
  const upper = symbol.toUpperCase();
  if (METALS.includes(upper)) return 'metals';
  return STOCK_OR_METAL.includes(upper) ? 'stocks' : 'crypto';
}

/** Telegram price alert for the asset: target price + direction, active rules with delete. */
export const PriceAlertControls: React.FC<{ symbol: string; marketClass?: string; className?: string }> = ({ symbol, marketClass, className = '' }) => {
  const { language } = useLanguage();
  const market = alertMarketClass(symbol, marketClass);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlertRule[]>([]);
  const [priceAlertPrice, setPriceAlertPrice] = useState('');
  const [priceAlertDirection, setPriceAlertDirection] = useState<'above' | 'below'>('above');
  const [priceAlertSaving, setPriceAlertSaving] = useState(false);
  const [priceAlertError, setPriceAlertError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetchPriceAlerts(symbol, market)
      .then(result => { if (!cancelled) setPriceAlerts(result.rules.filter(rule => rule.isEnabled)); })
      .catch(() => { if (!cancelled) setPriceAlerts([]); });
    return () => { cancelled = true; };
  }, [symbol, market]);

  const handleCreatePriceAlert = async () => {
    const parsed = Number(String(priceAlertPrice).replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setPriceAlertError(language === 'ro' ? 'Introdu un preț valid.' : 'Enter a valid price.');
      return;
    }
    setPriceAlertSaving(true);
    setPriceAlertError('');
    try {
      const result = await createPriceAlert(symbol, market, parsed, priceAlertDirection);
      setPriceAlerts(prev => [...prev.filter(rule => rule.id !== result.rule.id), result.rule]);
      setPriceAlertPrice('');
    } catch (error) {
      setPriceAlertError(error instanceof Error ? error.message : (language === 'ro' ? 'Nu am putut salva alerta de preț.' : 'Could not save the price alert.'));
    } finally {
      setPriceAlertSaving(false);
    }
  };

  const handleDeletePriceAlert = async (id: string) => {
    try {
      await deletePriceAlert(id);
      setPriceAlerts(prev => prev.filter(rule => rule.id !== id));
    } catch {}
  };

  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`} data-testid="price-alert-controls">
      <button
        type="button"
        onClick={() => setPriceAlertDirection(prev => prev === 'above' ? 'below' : 'above')}
        className="px-1.5 py-1 rounded-lg border text-[10px] font-bold bg-cyan-500/10 text-cyan-300 border-cyan-500/30 hover:bg-cyan-500/20 transition-all"
        title={language === 'ro' ? 'Comută direcția alertei (peste/sub țintă)' : 'Toggle alert direction (above/below target)'}
      >
        {priceAlertDirection === 'above' ? '≥' : '≤'}
      </button>
      <input
        value={priceAlertPrice}
        onChange={event => setPriceAlertPrice(event.target.value)}
        placeholder={language === 'ro' ? 'Preț' : 'Price'}
        inputMode="decimal"
        className="w-20 px-2 py-1 rounded-lg border text-[10px] font-mono bg-white/[0.03] text-slate-200 border-white/[0.08] focus:border-cyan-500/50 focus:outline-none"
      />
      <button
        type="button"
        onClick={handleCreatePriceAlert}
        disabled={priceAlertSaving}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold transition-all disabled:opacity-60 bg-cyan-500/10 text-cyan-300 border-cyan-500/30 hover:bg-cyan-500/20"
        title={priceAlertError || (language === 'ro' ? 'Setează alerta de preț pe Telegram' : 'Set the Telegram price alert')}
      >
        <BellRing className={`w-3.5 h-3.5 ${priceAlertSaving ? 'animate-pulse' : ''}`} />
        <span>{language === 'ro' ? 'Alertă preț' : 'Price alert'}</span>
      </button>
      {priceAlertError && <span className="text-[10px] text-rose-300">{priceAlertError}</span>}
      {priceAlerts.map(rule => (
        <span key={rule.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border-emerald-500/30">
          {rule.direction === 'above' ? '≥' : '≤'} {rule.targetPrice}
          <button
            type="button"
            onClick={() => handleDeletePriceAlert(rule.id)}
            className="text-slate-400 hover:text-rose-300 transition-colors"
            title={language === 'ro' ? 'Șterge alerta' : 'Delete alert'}
          >
            ×
          </button>
        </span>
      ))}
    </span>
  );
};
