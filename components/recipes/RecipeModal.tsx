'use client';

import { getOrCreateAppUser } from '@/lib/appUser';
import { scaleIngredients } from '@/lib/scaleIngredients';
import { createBrowserSupabase } from '@/lib/supabase';
import type { Ingredient, IngredientCategory, Recipe } from '@/lib/types';
import { convertToDisplayUnit, DISPLAY_UNIT_OPTIONS, type DisplayUnit } from '@/lib/unitConversions';
import { getWeeks, toLocalDateStr, type WeekKey } from '@/lib/weeks';
import UnitConversionModal, { type UnitConversionTarget } from '@/components/common/UnitConversionModal';
import { ArrowLeftRight, Clock, ExternalLink, FileDown, Flame, CalendarPlus, Minus, Plus, Scale, Star, Users, X } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';

interface RecipeModalProps {
  recipe: Recipe;
  onClose: () => void;
  onChanged?: (updated: Recipe) => void;
  /** Starting servings for cook mode — e.g. the servings planned for this day, instead of the recipe's default. */
  initialServings?: number;
}

function isCategory(item: unknown): item is IngredientCategory {
  return typeof item === 'object' && item !== null && 'category' in item && 'items' in item;
}

function flattenIngredients(ingredients: Ingredient[] | IngredientCategory[]): Ingredient[] {
  if (!ingredients || ingredients.length === 0) return [];
  if (isCategory(ingredients[0])) {
    return (ingredients as IngredientCategory[]).flatMap((g) => g.items);
  }
  return ingredients as Ingredient[];
}

/** Builds the unit-conversion popup's data for a (possibly servings-scaled) ingredient row, scaling its stored per-ingredient translations by the same ratio as the displayed amount. */
function toConversionTarget(ing: Ingredient): UnitConversionTarget {
  const base = typeof ing.amount === 'number' ? ing.amount : parseFloat(String(ing.amount));
  const scaledRaw = ing.scaled ?? ing.amount;
  const scaled = typeof scaledRaw === 'number' ? scaledRaw : parseFloat(String(scaledRaw));
  const ratio = base && !Number.isNaN(base) && !Number.isNaN(scaled) ? scaled / base : 1;

  const translations = ing.translations
    ? (Object.fromEntries(
        Object.entries(ing.translations).map(([key, value]) => [key, (value as number) * ratio]),
      ) as Ingredient['translations'])
    : undefined;

  return {
    ingredient: ing.ingredient,
    form: ing.form,
    amount: scaledRaw,
    unit: ing.unit,
    translations,
  };
}

export default function RecipeModal({ recipe, onClose, onChanged, initialServings }: RecipeModalProps) {
  const supabase = createBrowserSupabase();
  const weeks = getWeeks();

  const [view, setView] = useState<'details' | 'cook' | 'plan'>('details');
  const [rating, setRating] = useState<number>(recipe.rating ?? 0);
  const [savingRating, setSavingRating] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<WeekKey>('current');
  const [selectedDay, setSelectedDay] = useState<'any' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday'>('any');
  const [planServings, setPlanServings] = useState(String(Math.max(1, recipe.servings || 1)));
  const [planning, setPlanning] = useState(false);
  const [planMessage, setPlanMessage] = useState('');

  const [checkedIngredients, setCheckedIngredients] = useState<Record<string, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [conversionTarget, setConversionTarget] = useState<UnitConversionTarget | null>(null);

  // Cook mode: defaults to the planned servings (if opened from a meal-plan entry) instead of the recipe's base servings.
  const [cookServings, setCookServings] = useState(Math.max(1, initialServings ?? recipe.servings ?? 1));
  const [displayUnit, setDisplayUnit] = useState<DisplayUnit>('original');
  const [notesText, setNotesText] = useState((recipe.notes ?? []).join('\n'));
  const [savingNotes, setSavingNotes] = useState(false);

  useEffect(() => {
    setCookServings(Math.max(1, initialServings ?? recipe.servings ?? 1));
    setNotesText((recipe.notes ?? []).join('\n'));
  }, [recipe.id, initialServings]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const ingredients = recipe.ingredients ?? [];
  const grouped = ingredients.length > 0 && isCategory(ingredients[0]);

  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 1;
  const scaledIngredients = useMemo(
    () => scaleIngredients(ingredients, cookServings, baseServings),
    [ingredients, cookServings, baseServings],
  );
  const flatScaledIngredients = useMemo(() => flattenIngredients(scaledIngredients), [scaledIngredients]);

  /** Bolds ingredient names when they appear in a step's text and annotates them with the scaled, unit-converted amount. */
  const renderStepWithIngredients = (step: string) => {
    const ingredientMap = new Map<string, { amount: string; unit: string }>();
    flatScaledIngredients.forEach((ing) => {
      const name = String(ing.ingredient ?? '').trim();
      if (!name) return;
      const converted = convertToDisplayUnit(ing.scaled ?? ing.amount, ing.unit, displayUnit);
      ingredientMap.set(name.toLowerCase(), converted);
    });

    const names = Array.from(ingredientMap.keys()).sort((a, b) => b.length - a.length);
    if (names.length === 0) return step;

    const escaped = names.map((n) => n.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');
    const parts = step.split(regex);

    return parts.map((part, i) => {
      const info = ingredientMap.get(part.toLowerCase());
      if (!info) return <span key={i}>{part}</span>;
      const hasAmount = info.amount !== undefined && info.amount !== '' && info.amount !== 'null';
      const annotation = hasAmount ? ` (${info.amount}${info.unit ? ' ' + info.unit : ''})` : '';
      return (
        <strong key={i} className="font-semibold text-[#314A2E]">
          {part}{annotation}
        </strong>
      );
    });
  };

  const exportPdf = () => {
    const html = `
      <html><head><title>${recipe.title}</title>
      <style>
      body{font-family:Arial,sans-serif;padding:24px;color:#243124}
      h1{margin:0 0 10px}
      h2{margin:20px 0 8px;font-size:18px}
      li{margin:6px 0;line-height:1.4}
      .meta{color:#708C69;margin-bottom:14px}
      </style></head><body>
      <h1>${recipe.title}</h1>
      <div class="meta">${recipe.time || ''} ${recipe.servings ? ` - ${cookServings} servings` : ''}</div>
      <h2>Ingredients</h2>
      <ul>${flatScaledIngredients.map((i) => `<li>${[i.scaled ?? i.amount, i.unit, i.ingredient, i.form].filter(Boolean).join(' ')}</li>`).join('')}</ul>
      <h2>Instructions</h2>
      <ol>${(recipe.steps || []).map((s) => `<li>${s}</li>`).join('')}</ol>
      ${(recipe.notes && recipe.notes.length > 0) ? `<h2>Notes</h2><ul>${recipe.notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
      </body></html>`;

    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    w.print();
  };

  const updateRating = async (next: number) => {
    setRating(next);
    setSavingRating(true);
    const value = next === 0 ? null : next;
    const { error } = await supabase
      .from('recipes')
      .update({ rating: value, updated_at: new Date().toISOString() })
      .eq('recipe_id', Number(recipe.id));

    setSavingRating(false);
    if (!error && onChanged) {
      onChanged({ ...recipe, rating: value });
    }
  };

  const updateNotes = async () => {
    const notesArray = notesText.split('\n').map((n) => n.trim()).filter(Boolean);
    setSavingNotes(true);
    const { error } = await supabase
      .from('recipes')
      .update({ notes: notesArray, updated_at: new Date().toISOString() })
      .eq('recipe_id', Number(recipe.id));

    setSavingNotes(false);
    if (!error && onChanged) {
      onChanged({ ...recipe, notes: notesArray });
    }
  };

  const parsedPlanServings = Number.parseInt(planServings, 10);
  const isPlanServingsValid = planServings.length > 0 && Number.isInteger(parsedPlanServings) && parsedPlanServings >= 1;

  const planRecipe = async () => {
    if (!isPlanServingsValid) {
      setPlanMessage('Enter a valid number of servings.');
      return;
    }

    setPlanning(true);
    setPlanMessage('');

    const { data: authData } = await supabase.auth.getUser();
    const email = authData.user?.email?.toLowerCase().trim();
    if (!email) {
      setPlanMessage('Please sign in first.');
      setPlanning(false);
      return;
    }

    const profile = await getOrCreateAppUser(supabase, email);

    if (!profile) {
      setPlanMessage('Could not find your app user profile.');
      setPlanning(false);
      return;
    }

    const week = weeks[selectedWeek];
    const plannedDate = selectedDay === 'any'
      ? toLocalDateStr(week.Monday)
      : toLocalDateStr(week[selectedDay]);

    const { error } = await supabase.from('planned_recipes').insert({
      recipe_id: recipe.id,
      planned_date: plannedDate,
      day_of_week: selectedDay,
      servings: parsedPlanServings,
      app_user_id: profile.appUserId,
      is_cooked: false,
    });

    if (error) {
      setPlanMessage('Could not add to plan.');
    } else {
      setPlanMessage('Added to your meal plan.');
    }

    setPlanning(false);
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={recipe.title}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative z-10 flex flex-col w-full sm:max-w-2xl max-h-[95dvh] sm:max-h-[90vh] bg-white sm:rounded-2xl rounded-t-2xl overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.20)]">
        <div className="relative w-full aspect-[16/7] shrink-0 bg-[#EDE9E1]">
          {recipe.image ? (
            <Image src={recipe.image} alt={recipe.title} fill sizes="(max-width: 768px) 100vw, 672px" className="object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-[#A9B388]">
              <Flame size={42} />
            </div>
          )}

          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent" />
          <button onClick={onClose} className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#314A2E] shadow hover:bg-white transition-colors" aria-label="Close recipe">
            <X size={16} />
          </button>
        </div>

        <div className="px-5 pt-4 pb-2 border-b border-[#F0EDE6]">
          <h2 className="text-xl font-bold leading-snug text-[#243124]">{recipe.title}</h2>
          <div className="mt-2 mb-3 flex flex-wrap items-center gap-4">
            {recipe.time && <span className="flex items-center gap-1.5 text-sm text-[#708C69]"><Clock size={14} />{recipe.time}</span>}
            {recipe.servings ? <span className="flex items-center gap-1.5 text-sm text-[#708C69]"><Users size={14} />{cookServings} servings</span> : null}
            {recipe.source && (
              <a href={recipe.source} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm text-[#314A2E] underline underline-offset-2 hover:opacity-70 transition-opacity">
                <ExternalLink size={13} />Source
              </a>
            )}
          </div>

          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs text-[#708C69]">Rating:</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => updateRating(n)} className="text-[#D8CDB9] hover:scale-105 transition-transform" title={`Rate ${n}`}>
                <Star size={16} className={n <= rating ? 'fill-[#E9B949] text-[#E9B949]' : 'text-[#D8CDB9]'} />
              </button>
            ))}
            <button onClick={() => updateRating(0)} className="ml-1 text-xs text-[#708C69] underline">Clear</button>
            {savingRating && <span className="text-xs text-[#A9B388]">Saving...</span>}
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            <button onClick={exportPdf} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E4DC] bg-white px-3 py-1.5 text-xs font-medium text-[#243124] hover:border-[#314A2E]"><FileDown size={13} />Export PDF</button>
            <button onClick={() => setView('plan')} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E4DC] bg-white px-3 py-1.5 text-xs font-medium text-[#243124] hover:border-[#314A2E]"><CalendarPlus size={13} />Plan</button>
            <button onClick={() => setView('cook')} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E4DC] bg-white px-3 py-1.5 text-xs font-medium text-[#243124] hover:border-[#314A2E]"><Flame size={13} />Cook now</button>
          </div>

          <div className="flex gap-2">
            <button onClick={() => setView('details')} className={`rounded-md px-3 py-1 text-xs font-semibold ${view === 'details' ? 'bg-[#314A2E] text-white' : 'bg-[#F5F2EB] text-[#708C69]'}`}>Details</button>
            <button onClick={() => setView('cook')} className={`rounded-md px-3 py-1 text-xs font-semibold ${view === 'cook' ? 'bg-[#314A2E] text-white' : 'bg-[#F5F2EB] text-[#708C69]'}`}>Cook</button>
            <button onClick={() => setView('plan')} className={`rounded-md px-3 py-1 text-xs font-semibold ${view === 'plan' ? 'bg-[#314A2E] text-white' : 'bg-[#F5F2EB] text-[#708C69]'}`}>Plan</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pt-4 pb-8">
          {view === 'details' && (
            <>
              {recipe.tags?.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {recipe.tags.map((tag) => <span key={tag} className="rounded-full border border-[#E8E4DC] bg-[#F5F2EB] px-2.5 py-0.5 text-xs font-medium text-[#708C69]">{tag}</span>)}
                </div>
              )}

              {scaledIngredients.length > 0 && (
                <section className="mb-6">
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#708C69]">
                    Ingredients{cookServings !== baseServings ? ` (for ${cookServings} servings)` : ''}
                  </h3>
                  {grouped ? (
                    (scaledIngredients as IngredientCategory[]).map((group) => (
                      <div key={group.category} className="mb-4">
                        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#314A2E]">{group.category}</p>
                        <ul className="space-y-1">{group.items.map((ing, i) => <IngredientRow key={i} ingredient={ing} onConvert={() => setConversionTarget(toConversionTarget(ing))} />)}</ul>
                      </div>
                    ))
                  ) : (
                    <ul className="space-y-1">{(scaledIngredients as Ingredient[]).map((ing, i) => <IngredientRow key={i} ingredient={ing} onConvert={() => setConversionTarget(toConversionTarget(ing))} />)}</ul>
                  )}
                </section>
              )}

              {recipe.steps?.length > 0 && (
                <section>
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#708C69]">Instructions</h3>
                  <ol className="space-y-4">
                    {recipe.steps.map((step, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#314A2E] text-xs font-bold text-white">{i + 1}</span>
                        <p className="flex-1 text-sm leading-relaxed text-[#243124] pt-0.5">{step}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              <section className="mt-6">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#708C69]">Notes</h3>
                <textarea
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  onBlur={updateNotes}
                  placeholder="Add your personal notes, tips, or modifications here..."
                  rows={3}
                  className="w-full resize-none rounded-md border border-[#E8E4DC] px-3 py-2 text-sm text-[#243124] outline-none focus:border-[#314A2E]"
                />
                {savingNotes && <p className="mt-1 text-xs text-[#A9B388]">Saving...</p>}
              </section>
            </>
          )}

          {view === 'cook' && (
            <>
              <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F5F2EB] px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-[#243124]">Servings</span>
                  <div className="flex items-center gap-2 rounded-lg border border-[#E8E4DC] bg-white px-2 py-1">
                    <button
                      onClick={() => setCookServings((n) => Math.max(1, n - 1))}
                      aria-label="Decrease servings"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[#708C69] hover:bg-[#F0EDE6] hover:text-[#314A2E]"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-5 text-center text-sm font-semibold text-[#243124]">{cookServings}</span>
                    <button
                      onClick={() => setCookServings((n) => n + 1)}
                      aria-label="Increase servings"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-[#708C69] hover:bg-[#F0EDE6] hover:text-[#314A2E]"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-1.5 text-xs text-[#708C69]">
                  <Scale size={13} />
                  <select
                    value={displayUnit}
                    onChange={(e) => setDisplayUnit(e.target.value as DisplayUnit)}
                    className="rounded-md border border-[#E8E4DC] bg-white px-2 py-1 text-xs text-[#243124]"
                  >
                    {DISPLAY_UNIT_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </label>
              </section>

              <section className="mb-6">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#708C69]">Cook checklist</h3>
                <div className="space-y-2">
                  {flatScaledIngredients.map((ing, i) => {
                    const key = `ing-${i}`;
                    const checked = Boolean(checkedIngredients[key]);
                    const converted = convertToDisplayUnit(ing.scaled ?? ing.amount, ing.unit, displayUnit);
                    return (
                      <button key={key} onClick={() => setCheckedIngredients((p) => ({ ...p, [key]: !checked }))} className="w-full flex items-center gap-2 rounded-md border border-[#E8E4DC] px-2 py-2 text-left">
                        <span className={`h-4 w-4 rounded border flex items-center justify-center ${checked ? 'bg-[#314A2E] border-[#314A2E]' : 'border-[#CFC8BD]'}`}>
                          {checked && <Star size={10} className="text-white" />}
                        </span>
                        <span className={`text-sm ${checked ? 'line-through text-[#A9B388]' : 'text-[#243124]'}`}>
                          {[converted.amount, converted.unit, ing.ingredient, ing.form].filter(Boolean).join(' ')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section>
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#708C69]">Steps</h3>
                <div className="space-y-2">
                  {(recipe.steps || []).map((step, i) => {
                    const checked = Boolean(checkedSteps[i]);
                    return (
                      <button key={i} onClick={() => setCheckedSteps((p) => ({ ...p, [i]: !checked }))} className="w-full flex gap-2 rounded-md border border-[#E8E4DC] px-2 py-2 text-left">
                        <span className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center ${checked ? 'bg-[#314A2E] border-[#314A2E]' : 'border-[#CFC8BD]'}`}>
                          {checked && <Star size={10} className="text-white" />}
                        </span>
                        <span className={`text-sm ${checked ? 'line-through text-[#A9B388]' : 'text-[#243124]'}`}>{renderStepWithIngredients(step)}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {view === 'plan' && (
            <section>
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#708C69]">Plan this recipe</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
                <select value={selectedWeek} onChange={(e) => setSelectedWeek(e.target.value as WeekKey)} className="rounded-md border border-[#E8E4DC] px-2 py-2 text-sm">
                  <option value="last">Last week</option>
                  <option value="current">This week</option>
                  <option value="next">Next week</option>
                </select>
                <select value={selectedDay} onChange={(e) => setSelectedDay(e.target.value as any)} className="rounded-md border border-[#E8E4DC] px-2 py-2 text-sm">
                  <option value="any">Anyday</option>
                  <option value="Monday">Monday</option>
                  <option value="Tuesday">Tuesday</option>
                  <option value="Wednesday">Wednesday</option>
                  <option value="Thursday">Thursday</option>
                  <option value="Friday">Friday</option>
                  <option value="Saturday">Saturday</option>
                  <option value="Sunday">Sunday</option>
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={planServings}
                  onChange={(e) => setPlanServings(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Servings"
                  className="rounded-md border border-[#E8E4DC] px-2 py-2 text-sm"
                />
              </div>
              <button onClick={planRecipe} disabled={planning || !isPlanServingsValid} className="rounded-lg bg-[#314A2E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#243124] disabled:opacity-60">
                {planning ? 'Adding...' : 'Add to plan'}
              </button>
              {planMessage && <p className="mt-2 text-sm text-[#708C69]">{planMessage}</p>}
            </section>
          )}
        </div>
      </div>

      {conversionTarget && (
        <UnitConversionModal target={conversionTarget} onClose={() => setConversionTarget(null)} />
      )}
    </div>
  );
}

function IngredientRow({ ingredient, onConvert }: { ingredient: Ingredient; onConvert: () => void }) {
  const rawAmount = ingredient.scaled ?? ingredient.amount;
  const amount = rawAmount ? String(rawAmount) : '';
  const parts = [amount, ingredient.unit, ingredient.ingredient, ingredient.form].filter(Boolean).join(' ');
  return (
    <li className="flex items-start gap-2 text-sm text-[#243124]">
      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D97442]" />
      <span className="flex-1">{parts}</span>
      <button
        type="button"
        onClick={onConvert}
        aria-label={`Convert units for ${ingredient.ingredient}`}
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[#A9B388] hover:bg-[#F0EDE6] hover:text-[#314A2E]"
      >
        <ArrowLeftRight size={12} />
      </button>
    </li>
  );
}
