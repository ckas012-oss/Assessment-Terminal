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
  label = 'Insert Math:',
  targetOptions,
  selectedTarget,
  onTargetChange,
  compact = false,
}) => {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'p-1.5' : 'p-2'} bg-slate-50 border border-slate-200 rounded text-[11px]`}>
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-mono font-bold uppercase text-slate-500 flex items-center gap-1 shrink-0">
          <Sparkles className="w-3 h-3 text-amber-500" /> {label}
        </span>

        {targetOptions && targetOptions.length > 0 && onTargetChange && (
          <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
            <span className="text-[9px] font-mono font-bold uppercase text-slate-400">Target:</span>
            <div className="flex items-center gap-0.5">
              {targetOptions.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => onTargetChange(t.value)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                    selectedTarget === t.value
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto pt-1 sm:pt-0 sm:border-l sm:border-slate-200 sm:pl-2">
        {COMMON_MATH_SHORTCUTS.map((s, sIdx) => (
          <button
            key={sIdx}
            type="button"
            title={s.title}
            onClick={() => onInsert(s.template)}
            className="px-1.5 py-0.5 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-mono text-[11px] rounded border border-slate-200 hover:border-blue-300 transition-colors cursor-pointer active:scale-95"
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
};
