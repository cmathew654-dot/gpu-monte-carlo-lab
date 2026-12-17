import * as React from 'react';
import type { FrontierModelKey } from '../sim/frontier/types';
import type { CohortTone } from './gauntletPresentation';

/**
 * Authored geometric SVG marks (circle / square / triangle / diamond) matching
 * FrontierChart series symbols without using Unicode glyph icons.
 */
export function ModelMark({ model }: { model: FrontierModelKey }) {
  return (
    <svg
      className="model-mark"
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      {model === 'gbm' && <circle cx="6" cy="6" r="3.8" />}
      {model === 'bootstrap' && <rect x="2.2" y="2.2" width="7.6" height="7.6" />}
      {model === 'fattail' && <polygon points="6,1.8 10.4,9.8 1.6,9.8" />}
      {model === 'regime' && <polygon points="6,1.6 10.4,6 6,10.4 1.6,6" />}
    </svg>
  );
}

/**
 * Authored geometric SVG status marks for historical cohort chips and table rows.
 */
export function CohortStatusMark({ tone }: { tone: CohortTone }) {
  return (
    <svg
      className="cohort-mark"
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {tone === 'survived' && <polyline points="2.2,6.4 4.8,9 9.8,3" />}
      {tone === 'failed' && (
        <React.Fragment>
          <line x1="2.8" y1="2.8" x2="9.2" y2="9.2" />
          <line x1="9.2" y1="2.8" x2="2.8" y2="9.2" />
        </React.Fragment>
      )}
      {tone === 'exhausted' && (
        <React.Fragment>
          <circle cx="6" cy="6" r="3.6" />
          <line x1="6" y1="4" x2="6" y2="6.2" />
          <line x1="6" y1="6.2" x2="7.8" y2="6.2" />
        </React.Fragment>
      )}
    </svg>
  );
}
