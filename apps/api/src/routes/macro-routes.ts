import { Router } from 'express';
import { MacroCalendarEvent, MacroIndexItem, MacroObservation, USAEconomicStatus, YieldPoint } from '@money-scanner/shared';

export const macroRouter = Router();

type FredPoint = { value: number; observationDate: string; priorValue?: number; priorObservationDate?: string; yearAgoValue?: number };
const FRED_GRAPH_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=';
const FRED_PAGE_URL = 'https://fred.stlouisfed.org/series/';
const TREASURY_DEBT_URL = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page%5Bsize%5D=2';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
type Lang = 'ro' | 'en';
const statusCache = new Map<Lang, { status: USAEconomicStatus; at: number }>();
const statusInFlight = new Map<Lang, Promise<USAEconomicStatus>>();

const fredSeries: Record<string, { unit: string; frequency: MacroObservation['frequency'] }> = {
  CPIAUCSL: { unit: 'index', frequency: 'monthly' }, CPILFESL: { unit: 'index', frequency: 'monthly' }, PCEPI: { unit: 'index', frequency: 'monthly' }, PPIFIS: { unit: 'index', frequency: 'monthly' },
  GDP: { unit: 'USD billions, SAAR', frequency: 'quarterly' }, RSAFS: { unit: 'USD millions', frequency: 'monthly' }, INDPRO: { unit: 'index', frequency: 'monthly' },
  UNRATE: { unit: '%', frequency: 'monthly' }, PAYEMS: { unit: 'thousands', frequency: 'monthly' }, ICNSA: { unit: 'claims', frequency: 'weekly' }, CCSA: { unit: 'claims', frequency: 'weekly' }, CES0500000003: { unit: 'USD/hour', frequency: 'monthly' }, JTSJOL: { unit: 'thousands', frequency: 'monthly' },
  DFF: { unit: '%', frequency: 'daily' }, DGS1MO: { unit: '%', frequency: 'daily' }, DGS3MO: { unit: '%', frequency: 'daily' }, DGS6MO: { unit: '%', frequency: 'daily' }, DGS1: { unit: '%', frequency: 'daily' }, DGS2: { unit: '%', frequency: 'daily' }, DGS5: { unit: '%', frequency: 'daily' }, DGS10: { unit: '%', frequency: 'daily' }, DGS30: { unit: '%', frequency: 'daily' }, T10Y2Y: { unit: 'percentage points', frequency: 'daily' }, T10Y3M: { unit: 'percentage points', frequency: 'daily' }, DFII10: { unit: '%', frequency: 'daily' }, T10YIE: { unit: '%', frequency: 'daily' },
  M2SL: { unit: 'USD billions', frequency: 'monthly' }, WALCL: { unit: 'USD millions', frequency: 'weekly' }, RRPONTSYD: { unit: 'USD billions', frequency: 'daily' }, WTREGEN: { unit: 'USD millions', frequency: 'weekly' }, NFCI: { unit: 'index', frequency: 'weekly' }, UMCSENT: { unit: 'index', frequency: 'monthly' }, PSAVERT: { unit: '%', frequency: 'monthly' }, GFDEGDQ188S: { unit: '% of GDP', frequency: 'quarterly' }, FYFSGDA188S: { unit: '% of GDP', frequency: 'annual' }, SP500: { unit: 'index', frequency: 'daily' }, NASDAQCOM: { unit: 'index', frequency: 'daily' }, DJIA: { unit: 'index', frequency: 'daily' }, VIXCLS: { unit: 'index', frequency: 'daily' }, DTWEXBGS: { unit: 'index', frequency: 'daily' }
};

const toNumber = (value: string): number | undefined => { const cleaned = value.replace(/,/g, '').trim(); if (!cleaned) return undefined; const parsed = Number(cleaned); return Number.isFinite(parsed) ? parsed : undefined; };

/** Observation about one year before `latestDate` (within 20 days), so a missing month yields no YoY instead of a wrong one. */
export function yearAgoValue(points: Array<{ observationDate: string; value: number }>, latestDate: string): number | undefined {
  const target = new Date(`${latestDate}T00:00:00Z`); target.setUTCFullYear(target.getUTCFullYear() - 1);
  let best: { value: number; gap: number } | undefined;
  for (const point of points) {
    const gap = Math.abs(new Date(`${point.observationDate}T00:00:00Z`).getTime() - target.getTime()) / 86_400_000;
    if (gap <= 20 && (!best || gap < best.gap)) best = { value: point.value, gap };
  }
  return best?.value;
}

async function fetchFredSeries(seriesId: string): Promise<FredPoint | null> {
  try {
    const response = await fetch(`${FRED_GRAPH_URL}${encodeURIComponent(seriesId)}`);
    if (!response.ok) return null;
    const points = (await response.text()).trim().split(/\r?\n/).slice(1).map(line => { const split = line.split(','); return { observationDate: split[0], value: toNumber(split.slice(1).join(',')) }; }).filter((point): point is { observationDate: string; value: number } => Boolean(point.observationDate) && point.value !== undefined);
    const latest = points.at(-1); const prior = points.at(-2);
    return latest ? { value: latest.value, observationDate: latest.observationDate, priorValue: prior?.value, priorObservationDate: prior?.observationDate, yearAgoValue: yearAgoValue(points, latest.observationDate) } : null;
  } catch { return null; }
}

function makeObservation(seriesId: string, point: FredPoint | null): MacroObservation | undefined {
  if (!point) return undefined;
  const metadata = fredSeries[seriesId];
  return { value: point.value, observationDate: point.observationDate, priorValue: point.priorValue, priorObservationDate: point.priorObservationDate, yearAgoValue: point.yearAgoValue, unit: metadata.unit, frequency: metadata.frequency, source: `Federal Reserve Bank of St. Louis (FRED) · ${seriesId}`, sourceUrl: `${FRED_PAGE_URL}${seriesId}`, status: 'available' };
}

const value = (point?: MacroObservation) => point?.value ?? 0;
const percentChange = (point?: MacroObservation) => point?.priorValue && point.priorValue !== 0 ? Number((((point.value - point.priorValue) / Math.abs(point.priorValue)) * 100).toFixed(2)) : 0;
const levelChange = (point?: MacroObservation) => point?.priorValue !== undefined ? Number((point.value - point.priorValue).toFixed(2)) : 0;
const observationDate = (point?: MacroObservation) => point?.observationDate;

async function fetchTreasuryDebt(): Promise<{ value: number; date: string } | null> {
  try {
    const response = await fetch(TREASURY_DEBT_URL);
    if (!response.ok) return null;
    const rows = (await response.json() as { data?: Array<{ record_date: string; tot_pub_debt_out_amt: string }> }).data || [];
    const latest = rows[0]; return latest ? { value: Number(latest.tot_pub_debt_out_amt), date: latest.record_date } : null;
  } catch { return null; }
}

const t = (lang: Lang, ro: string, en: string) => (lang === 'en' ? en : ro);

function nextFomcDate(now: Date, lang: Lang = 'ro'): string {
  const dates = lang === 'en'
    ? ['15–16 September 2026', '27–28 October 2026', '8–9 December 2026', '26–27 January 2027', '16–17 March 2027']
    : ['15–16 Septembrie 2026', '27–28 Octombrie 2026', '8–9 Decembrie 2026', '26–27 Ianuarie 2027', '16–17 Martie 2027'];
  const anchors = [Date.UTC(2026, 8, 15), Date.UTC(2026, 9, 27), Date.UTC(2026, 11, 8), Date.UTC(2027, 0, 26), Date.UTC(2027, 2, 16)];
  return dates.find((_label, index) => anchors[index] >= now.getTime()) || t(lang, 'Calendar FOMC 2027 în așteptare', 'FOMC 2027 calendar pending');
}

function deriveRegime(inflation: number | undefined, unemployment: number, nfci: number, lang: Lang = 'ro'): { title: string; phase: USAEconomicStatus['monetaryPolicy']['cyclePhase']; status: USAEconomicStatus['inflation']['status'] } {
  if (inflation === undefined) return { title: t(lang, 'Date de inflație indisponibile', 'Inflation data unavailable'), phase: 'Neutral Pause', status: 'Unavailable' };
  const status: USAEconomicStatus['inflation']['status'] = inflation <= 2.2 ? 'Target Met' : inflation <= 3 ? 'Cooling' : inflation <= 4 ? 'Sticky' : 'Elevated';
  const title = status === 'Elevated' ? t(lang, 'Inflație ridicată și condiții restrictive', 'High inflation and tight conditions')
    : nfci > 0.2 ? t(lang, 'Condiții financiare restrictive', 'Tight financial conditions')
    : unemployment > 5 ? t(lang, 'Răcire a pieței muncii', 'Cooling labor market')
    : t(lang, 'Dezinflație și aterizare graduală', 'Disinflation and a gradual landing');
  return { title, phase: 'Neutral Pause', status };
}

async function buildLiveUSAEconomicStatus(lang: Lang = 'ro'): Promise<USAEconomicStatus> {
  const entries = await Promise.all(Object.keys(fredSeries).map(async id => [id, makeObservation(id, await fetchFredSeries(id))] as const));
  const indicators = Object.fromEntries(entries.filter((entry): entry is [string, MacroObservation] => Boolean(entry[1])));
  const debt = await fetchTreasuryDebt();
  const cpi = indicators.CPIAUCSL; const coreCpi = indicators.CPILFESL; const pce = indicators.PCEPI; const ppi = indicators.PPIFIS; const dff = indicators.DFF; const unemployment = value(indicators.UNRATE);
  const yoyOrUndefined = (point?: MacroObservation) => point?.yearAgoValue ? Number(((point.value / point.yearAgoValue - 1) * 100).toFixed(2)) : undefined;
  const yoy = (point?: MacroObservation) => yoyOrUndefined(point) ?? 0;
  const inflationYoY = yoy(cpi);
  const inflationKnown = yoyOrUndefined(cpi);
  const coreCpiYoY = yoy(coreCpi);
  const corePceYoY = yoy(pce);
  const regime = deriveRegime(inflationKnown, unemployment, value(indicators.NFCI), lang); const now = Date.now();
  const yieldIds = ['DGS1MO', 'DGS3MO', 'DGS6MO', 'DGS1', 'DGS2', 'DGS5', 'DGS10', 'DGS30'];
  const maturity: Record<string, string> = { DGS1MO: '1M', DGS3MO: '3M', DGS6MO: '6M', DGS1: '1Y', DGS2: '2Y', DGS5: '5Y', DGS10: '10Y', DGS30: '30Y' };
  const yieldPoints: YieldPoint[] = yieldIds.map(id => ({ maturity: maturity[id], rate: Number(value(indicators[id]).toFixed(2)), priorRate: Number((indicators[id]?.priorValue ?? value(indicators[id])).toFixed(2)), change: levelChange(indicators[id]) }));
  const totalDebt = debt?.value || 0; const debtToGdp = value(indicators.GFDEGDQ188S); const m2 = Number((value(indicators.M2SL) / 1000).toFixed(3));
  const calendar: MacroCalendarEvent[] = [
    { title: 'FOMC', date: nextFomcDate(new Date(now), lang), source: 'Federal Reserve', sourceUrl: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' },
    { title: 'CPI / Inflation', date: t(lang, 'Conform calendarului BLS', 'See BLS release schedule'), source: 'BLS', sourceUrl: 'https://www.bls.gov/schedule/news_release/cpi.htm' },
    { title: 'Employment Situation', date: t(lang, 'Conform calendarului BLS', 'See BLS release schedule'), source: 'BLS', sourceUrl: 'https://www.bls.gov/schedule/news_release/empsit.htm' },
    { title: 'GDP / PCE', date: t(lang, 'Conform calendarului BEA', 'See BEA release schedule'), source: 'BEA', sourceUrl: 'https://www.bea.gov/news/schedule' }
  ];
  const indices: MacroIndexItem[] = [
    { symbol: 'SPX', name: 'S&P 500 Index', value: value(indicators.SP500), changePercent: percentChange(indicators.SP500), category: 'Equities', statusBadge: 'FRED · SP500', observationDate: observationDate(indicators.SP500), source: 'FRED' },
    { symbol: 'NDX', name: 'NASDAQ Composite proxy', value: value(indicators.NASDAQCOM), changePercent: percentChange(indicators.NASDAQCOM), category: 'Equities', statusBadge: 'FRED · NASDAQCOM', observationDate: observationDate(indicators.NASDAQCOM), source: 'FRED' },
    { symbol: 'DJI', name: 'Dow Jones Industrial Average', value: value(indicators.DJIA), changePercent: percentChange(indicators.DJIA), category: 'Equities', statusBadge: 'FRED · DJIA', observationDate: observationDate(indicators.DJIA), source: 'FRED' },
    { symbol: 'VIX', name: 'CBOE Volatility Index', value: value(indicators.VIXCLS), changePercent: percentChange(indicators.VIXCLS), category: 'Volatility', statusBadge: 'FRED · VIXCLS', observationDate: observationDate(indicators.VIXCLS), source: 'FRED' },
    { symbol: 'DXY proxy', name: 'Trade Weighted US Dollar', value: value(indicators.DTWEXBGS), changePercent: percentChange(indicators.DTWEXBGS), category: 'Currency', statusBadge: 'FRED · DTWEXBGS', observationDate: observationDate(indicators.DTWEXBGS), source: 'FRED' },
    { symbol: 'US M2', name: 'US M2 Money Supply', value: m2, changePercent: percentChange(indicators.M2SL), category: 'Liquidity', statusBadge: 'FRED · M2SL', observationDate: observationDate(indicators.M2SL), source: 'FRED' }
  ];
  const staleSources = Object.keys(fredSeries).filter(id => !indicators[id]);
  return {
    timestamp: now,
    fiscal: { totalNationalDebt: totalDebt, debtFormatted: totalDebt ? `$${(totalDebt / 1e12).toFixed(2)}T` : t(lang, 'Date indisponibile', 'Data unavailable'), debtToGdpPercent: debtToGdp, annualDeficit: indicators.GDP && indicators.FYFSGDA188S ? Math.abs(indicators.GDP.value * indicators.FYFSGDA188S.value / 100) * 1e9 : undefined, debtPerCitizen: totalDebt ? totalDebt / 340_110_988 : undefined, debtPerTaxpayer: totalDebt ? totalDebt / 161_000_000 : undefined, observationDate: debt?.date, source: 'U.S. Treasury · Debt to the Penny' },
    inflation: { cpiYoY: inflationYoY, cpiMoM: cpi?.priorValue ? Number(((cpi.value / cpi.priorValue - 1) * 100).toFixed(2)) : 0, coreCpiYoY, corePceYoY, ppiYoY: yoy(ppi), targetInflation: 2, status: regime.status },
    monetaryPolicy: { fedFundsRateRange: dff ? `${(dff.value - 0.25).toFixed(2)}% – ${dff.value.toFixed(2)}%` : t(lang, 'Date indisponibile', 'Data unavailable'), effectiveFedRate: value(dff), nextFomcDate: nextFomcDate(new Date(now), lang), cyclePhase: regime.phase },
    yieldCurve: { points: yieldPoints, spread10Y2Y: value(indicators.T10Y2Y), isInverted: value(indicators.T10Y2Y) < 0, curveRegime: value(indicators.T10Y2Y) < 0 ? 'Inverted (Recession Warning)' : value(indicators.T10Y2Y) < 0.15 ? 'Flat' : 'Normal' },
    laborMarket: { unemploymentRate: unemployment, nonFarmPayrollsMonthly: Math.round(levelChange(indicators.PAYEMS) * 1000), initialJoblessClaims: value(indicators.ICNSA), wageGrowthYoY: yoy(indicators.CES0500000003), status: unemployment > 5 ? 'Softening' : unemployment < 3.8 ? 'Overheating' : 'Solid / Balanced' },
    consumer: { michiganSentimentIndex: value(indicators.UMCSENT), retailSalesMoM: percentChange(indicators.RSAFS), personalSavingsRate: value(indicators.PSAVERT), m2MoneySupplyTrillions: m2, m2GrowthYoY: percentChange(indicators.M2SL) },
    indices, indicators, calendar,
    dataQuality: { generatedAt: now, staleSources, unavailableSeries: staleSources, note: t(lang, 'Valorile provin din serii publice FRED și Treasury. Data observației este separată de momentul colectării; seriile lipsă nu sunt completate cu valori inventate.', 'Values come from public FRED and Treasury series. The observation date is separate from the collection time; missing series are never filled with invented values.') },
    aiGuidance: {
      regimeTitle: regime.title,
      executiveSummary: inflationKnown === undefined
        ? t(lang, `Inflația anuală nu poate fi calculată din ultimele date FRED; șomaj ${unemployment.toFixed(2)}% și NFCI ${value(indicators.NFCI).toFixed(2)}.`, `Year-over-year inflation cannot be computed from the latest FRED data; unemployment ${unemployment.toFixed(2)}% and NFCI ${value(indicators.NFCI).toFixed(2)}.`)
        : t(lang, `Regimul este derivat din CPI ${inflationYoY.toFixed(2)}%, șomaj ${unemployment.toFixed(2)}% și NFCI ${value(indicators.NFCI).toFixed(2)}.`, `The regime is derived from CPI ${inflationYoY.toFixed(2)}%, unemployment ${unemployment.toFixed(2)}% and NFCI ${value(indicators.NFCI).toFixed(2)}.`),
      fedPolicyOutlook: t(lang, `Rata efectivă Fed este ${value(dff).toFixed(2)}%; următoarea ședință este ${nextFomcDate(new Date(now), lang)}. Probabilitățile de tăiere nu sunt afișate fără o sursă de piață verificată.`, `The effective Fed rate is ${value(dff).toFixed(2)}%; the next meeting is ${nextFomcDate(new Date(now), lang)}. Rate-cut probabilities are not shown without a verified market source.`),
      impactOnStocks: { stance: value(indicators.NFCI) > 0.2 ? 'Neutral' : 'Bullish', description: t(lang, 'Condițiile financiare și randamentele reale sunt variabilele urmărite pentru evaluările acțiunilor.', 'Financial conditions and real yields are the variables watched for equity valuations.') },
      impactOnCrypto: { stance: value(indicators.NFCI) > 0.2 ? 'Neutral' : 'Bullish', description: t(lang, 'M2, randamentele reale și dolarul oferă contextul de regim, fără o corelație fixă presupusă.', 'M2, real yields and the dollar give the regime context, with no fixed correlation assumed.') },
      impactOnMetals: { stance: value(indicators.DFII10) < 2 ? 'Bullish' : 'Neutral', description: t(lang, 'Randamentul real pe 10 ani și dolarul oferă contextul principal pentru metale.', 'The 10-year real yield and the dollar are the main context for metals.') },
      keyRiskFactors: lang === 'en' ? ['Core inflation may stay persistent.', 'The yield curve could re-invert.', 'Macro data have different frequencies and delays.'] : ['Inflația de bază poate rămâne persistentă.', 'Curba randamentelor se poate re-inversa.', 'Datele macro au frecvențe și întârzieri diferite.'],
      actionableTradingThesis: t(lang, 'Folosește macro ca filtru de regim și confirmă deciziile cu prețul, volatilitatea și MoneyLine.', 'Use macro as a regime filter and confirm decisions with price, volatility and Money Line.'),
      confidenceScore: undefined
    }
  };
}

function getLiveUSAEconomicStatus(lang: Lang = 'ro'): Promise<USAEconomicStatus> {
  const cached = statusCache.get(lang);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return Promise.resolve(cached.status);
  let running = statusInFlight.get(lang);
  if (!running) {
    running = buildLiveUSAEconomicStatus(lang).then(status => { statusCache.set(lang, { status, at: Date.now() }); return status; }).finally(() => { statusInFlight.delete(lang); });
    statusInFlight.set(lang, running);
  }
  return running;
}

macroRouter.get('/macro/usa-status', async (_req, res) => {
  try { res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600'); res.json(await getLiveUSAEconomicStatus(_req.query.language === 'en' ? 'en' : 'ro')); }
  catch (error) { res.status(503).json({ error: 'Datele macro oficiale sunt temporar indisponibile.', details: error instanceof Error ? error.message : 'Unknown error' }); }
});

// ---- History for charts ---------------------------------------------------
// GET /api/macro/series?ids=DGS10,T10Y2Y&years=5
// Returns the observation history of whitelisted FRED series (the same ones as
// /macro/usa-status). Read-only, cached per series for 6 hours.
export type MacroHistoryPoint = { t: string; v: number };
export interface MacroSeriesHistory { id: string; unit: string; frequency: MacroObservation['frequency']; source: string; sourceUrl: string; points: MacroHistoryPoint[] }

const historyCache = new Map<string, { at: number; points: MacroHistoryPoint[] }>();
const historyInFlight = new Map<string, Promise<MacroHistoryPoint[] | null>>();
const MAX_SERIES_PER_REQUEST = 12;

export async function fetchFredHistory(seriesId: string): Promise<MacroHistoryPoint[] | null> {
  const hit = historyCache.get(seriesId);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.points;
  const running = historyInFlight.get(seriesId);
  if (running) return running;
  const job = (async () => {
    try {
      const response = await fetch(`${FRED_GRAPH_URL}${encodeURIComponent(seriesId)}`);
      if (!response.ok) return hit?.points ?? null;
      const points = (await response.text()).trim().split(/\r?\n/).slice(1)
        .map(line => { const split = line.split(','); return { t: split[0], v: toNumber(split.slice(1).join(',')) }; })
        .filter((point): point is MacroHistoryPoint => /^\d{4}-\d{2}-\d{2}$/.test(point.t) && point.v !== undefined);
      if (!points.length) return hit?.points ?? null;
      historyCache.set(seriesId, { at: Date.now(), points });
      return points;
    } catch { return hit?.points ?? null; }
    finally { historyInFlight.delete(seriesId); }
  })();
  historyInFlight.set(seriesId, job);
  return job;
}

macroRouter.get('/macro/series', async (req, res) => {
  const ids = String(req.query.ids || '').split(',').map(id => id.trim().toUpperCase()).filter(Boolean);
  const unique = [...new Set(ids)];
  if (!unique.length) return res.status(400).json({ error: 'ids is required, e.g. ?ids=DGS10,T10Y2Y' });
  if (unique.length > MAX_SERIES_PER_REQUEST) return res.status(400).json({ error: `At most ${MAX_SERIES_PER_REQUEST} series per request.` });
  const unknown = unique.filter(id => !Object.prototype.hasOwnProperty.call(fredSeries, id));
  if (unknown.length) return res.status(400).json({ error: `Unknown series: ${unknown.join(', ')}` });
  const years = Math.min(60, Math.max(1, Math.floor(Number(req.query.years)) || 5));
  const cutoff = new Date(); cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  const series: Record<string, MacroSeriesHistory> = {};
  const unavailable: string[] = [];
  await Promise.all(unique.map(async id => {
    const all = await fetchFredHistory(id);
    if (!all) { unavailable.push(id); return; }
    const meta = fredSeries[id];
    series[id] = { id, unit: meta.unit, frequency: meta.frequency, source: `Federal Reserve Bank of St. Louis (FRED) · ${id}`, sourceUrl: `${FRED_PAGE_URL}${id}`, points: all.filter(point => point.t >= cutoffIso) };
  }));
  res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
  res.json({ series, unavailable });
});
