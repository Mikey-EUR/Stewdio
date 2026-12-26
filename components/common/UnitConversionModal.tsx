'use client';

import { getStandardConversions } from '@/lib/unitConversions';
import { X } from 'lucide-react';
import { useEffect } from 'react';

const TRANSLATION_LABELS: Record<string, string> = {
  g: 'g',
  ml: 'ml',
  cups: 'cup',
  tbsp: 'tbsp',
  tsp: 'tsp',
};

export interface UnitConversionTarget {
  ingredient: string;
  form?: string;
  amount: string | number;
  unit: string;
  /** Density-based equivalents for this specific ingredient entry, e.g. "2 tbsp flour = 16g". */
  translations?: Partial<Record<'g' | 'ml' | 'cups' | 'tbsp' | 'tsp', number>>;
}

function formatNum(n: number): string {
  return n % 1 === 0 ? String(n) : n.toFixed(2).replace(/\.00$/, '');
}

/** Shows how an ingredient amount translates into other units — both the ingredient-specific, density-based equivalents stored with the recipe, and the always-fixed standard unit conversions (lb -> g, tbsp -> ml, etc). Used in the recipe details view and the grocery list. */
export default function UnitConversionModal({
  target,
  onClose,
}: {
  target: UnitConversionTarget;
  onClose: () => void;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const { ingredient, form, amount, unit, translations } = target;

  const specificEntries = Object.entries(translations ?? {}).filter(
    (entry): entry is [string, number] => typeof entry[1] === 'number' && !Number.isNaN(entry[1]),
  );
  const specificUnits = new Set(specificEntries.map(([key]) => TRANSLATION_LABELS[key] ?? key));
  const standard = getStandardConversions(amount, unit).filter((c) => !specificUnits.has(c.unit));

  return (
    <div
      className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div className="absolute inset-0 bg-black/50" />
      <div
        className="relative z-10 w-full sm:max-w-sm max-h-[75vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="font-bold text-[#243124] text-base capitalize">{ingredient}</h3>
            {form && <p className="text-xs text-[#708C69]">{form}</p>}
          </div>
          <button onClick={onClose} className="text-[#A9B388] hover:text-[#243124]" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p className="mb-4 text-sm font-semibold text-[#314A2E]">{amount} {unit}</p>

        {specificEntries.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#A9B388]">For this ingredient</p>
            <div className="space-y-1.5">
              {specificEntries.map(([key, value]) => (
                <div key={key} className="flex items-center justify-between rounded-lg bg-[#FAF8F2] px-3 py-2 text-sm">
                  <span className="text-[#708C69]">{amount} {unit} =</span>
                  <span className="font-semibold text-[#243124]">{formatNum(value)} {TRANSLATION_LABELS[key] ?? key}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {standard.length > 0 ? (
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#A9B388]">Standard conversions</p>
            <div className="space-y-1.5">
              {standard.map((c) => (
                <div key={c.unit} className="flex items-center justify-between rounded-lg bg-[#FAF8F2] px-3 py-2 text-sm">
                  <span className="text-[#708C69]">{amount} {unit} =</span>
                  <span className="font-semibold text-[#243124]">{c.amount} {c.unit}</span>
                </div>
              ))}
            </div>
          </div>
        ) : specificEntries.length === 0 ? (
          <p className="text-sm text-[#A9B388]">No conversions available for &quot;{unit}&quot;.</p>
        ) : null}
      </div>
    </div>
  );
}
