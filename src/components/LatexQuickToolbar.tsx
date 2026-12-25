/*
 * Copyright (c) 2026 Paolo Angelo D. Samson. All rights reserved.
 */

import React from 'react';
import { Sparkles } from 'lucide-react';

export interface MathShortcut {
  label: string;
  template: string;
  title: string;
}

export const COMMON_MATH_SHORTCUTS: MathShortcut[] = [
  { label: 'a/b', template: '$\\frac{a}{b}$', title: 'Fraction' },
  { label: '√x', template: '$\\sqrt{x}$', title: 'Square Root' },
  { label: 'x²', template: '$x^2$', title: 'Exponent / Power' },
  { label: 'xᵢ', template: '$x_i$', title: 'Subscript' },
  { label: 'π', template: '$\\pi$', title: 'Pi (π)' },
  { label: 'θ', template: '$\\theta$', title: 'Theta (θ)' },
  { label: 'Δ', template: '$\\Delta$', title: 'Delta (Δ)' },
  { label: 'Ω', template: '$\\Omega$', title: 'Omega (Ω)' },
  { label: '±', template: '$\\pm$', title: 'Plus-Minus (±)' },
  { label: '×', template: '$\\times$', title: 'Multiplication (×)' },
  { label: '÷', template: '$\\div$', title: 'Division (÷)' },
  { label: '≤', template: '$\\le$', title: 'Less than or equal (≤)' },
  { label: '≥', template: '$\\ge$', title: 'Greater than or equal (≥)' },
  { label: '≠', template: '$\\neq$', title: 'Not equal (≠)' },
  { label: '≈', template: '$\\approx$', title: 'Approximate (≈)' },
  { label: '°', template: '$^\\circ$', title: 'Degree (°)' },
  { label: '∞', template: '$\\infty$', title: 'Infinity (∞)' },
  { label: '∫', template: '$\\int_{a}^{b} f(x) dx$', title: 'Definite Integral' },
  { label: '∑', template: '$\\sum_{i=1}^{n}$', title: 'Summation' },
  { label: 'v⃗', template: '$\\vec{v}$', title: 'Vector' },
];

interface LatexQuickToolbarProps {
  onInsert: (template: string) => void;
  label?: string;
  targetOptions?: { label: string; value: string }[];
  selectedTarget?: string;
  onTargetChange?: (target: string) => void;
  compact?: boolean;
}

export const LatexQuickToolbar: React.FC<LatexQuickToolbarProps> = ({
  onInsert,
  label = 'Insert math',
  targetOptions,
  selectedTarget,
  onTargetChange,
  compact = false,
}) => {
  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        compact ? 'p-2' : 'p-2.5'
      } bg-ocean-50/80 border border-ocean-200/80 rounded-lg text-xs`}
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-ocean-800 flex items-center gap-1 shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-ocean-500" /> {label}
        </span>

        {targetOptions && targetOptions.length > 0 && onTargetChange && (
          <div className="flex items-center gap-1 pl-2 border-l border-ocean-200">
            <span className="text-[11px] text-slate-500">Target:</span>
            <div className="flex items-center gap-1">
              {targetOptions.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => onTargetChange(t.value)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    selectedTarget === t.value
                      ? 'bg-ocean-700 text-white'
                      : 'bg-white text-slate-600 border border-ocean-200 hover:bg-ocean-100/70'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto pt-1.5 sm:pt-0 sm:border-l sm:border-ocean-200 sm:pl-2">
        {COMMON_MATH_SHORTCUTS.map((s, sIdx) => (
          <button
            key={sIdx}
            type="button"
            title={s.title}
            onClick={() => onInsert(s.template)}
            className="px-2 py-0.5 bg-white hover:bg-ocean-100 text-ocean-900 hover:text-ocean-950 font-mono text-[11px] rounded-md border border-ocean-200/80 transition-colors cursor-pointer"
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
};
