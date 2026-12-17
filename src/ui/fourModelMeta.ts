import type { FrontierModelKey } from '../sim/frontier/types';

export interface FourModelMeta {
  key: FrontierModelKey;
  label: string;
  short: string;
  color: string;
}

export const FOUR_MODEL_META: readonly FourModelMeta[] = [
  { key: 'regime', label: 'Volatility Regimes', short: 'Regime-t', color: '#1f6449' },
  { key: 'bootstrap', label: 'Historical (1926–2025)', short: 'Bootstrap', color: '#24578a' },
  { key: 'gbm', label: 'Bell Curve (GBM)', short: 'GBM', color: '#64748b' },
  { key: 'fattail', label: 'Fat-Tail (Student-t)', short: 'Student-t', color: '#b47814' },
];
