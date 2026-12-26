'use client';

import RecipeModal from '@/components/recipes/RecipeModal';
import { getOrCreateAppUser } from '@/lib/appUser';
import { useAppData } from '@/lib/DataProvider';
import {
    flattenIngredientsToRows,
    groupIngredientRows,
    replaceRecipeIngredients,
    slugify,
    uploadRecipeImage,
    type EditableIngredientRow,
} from '@/lib/recipeIngredients';
import { createBrowserSupabase } from '@/lib/supabase';
import type { Recipe, RecipeCollection } from '@/lib/types';
import {
    BookOpen,
    Check,
    Clock,
    FolderCog,
    ImagePlus,
    Pencil,
    Plus,
    Search,
    Star,
    Trash2,
    Users,
    UtensilsCrossed,
    X,
    AlertCircle
} from 'lucide-react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';

type SortMode = 'recent' | 'alpha' | 'rating';
type ViewMode = 'grid' | 'list';

const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: 'recent', label: 'Recently added' },
  { value: 'alpha', label: 'A-Z' },
  { value: 'rating', label: 'Top rated' },
];

function recipeImage(recipe: Recipe): string | null {
  return recipe.image ?? null;
}

function hasRecipeInCollection(collection: RecipeCollection, recipeId: string): boolean {
  return (collection.recipe_ids ?? []).includes(Number(recipeId));
}

function RecipeCard({
  recipe,
  onOpen,
  onEdit,
  onDelete,
}: {
  recipe: Recipe;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="w-full rounded-xl border border-[#E8E4DC] bg-white overflow-hidden shadow-[0_1px_4px_rgba(36,49,36,0.07)] hover:shadow-[0_4px_16px_rgba(36,49,36,0.12)] transition-all duration-200">
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left"
      >
        <div className="relative w-full aspect-[4/3] bg-[#EDE9E1]">
          {recipe.image ? (
            <Image
              src={recipe.image}
              alt={recipe.title}
              fill
              sizes="(max-width:640px) 50vw,(max-width:1024px) 33vw,25vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-[#A9B388]">
              <UtensilsCrossed size={36} />
            </div>
          )}
          {recipe.rating != null && recipe.rating > 0 && (
            <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5">
              <Star size={10} className="fill-yellow-400 text-yellow-400" />
              <span className="text-xs font-semibold text-white">{recipe.rating.toFixed(1)}</span>
            </div>
          )}
        </div>
        <div className="flex gap-2.5 px-3 py-3">
          <div className="w-[3px] shrink-0 self-stretch rounded-sm bg-[#D97442]" />
          <div className="min-w-0 flex-1">
            <p className="mb-1.5 line-clamp-2 text-sm font-semibold leading-snug text-[#243124]">{recipe.title}</p>
            <div className="flex flex-wrap gap-3">
              {recipe.time && (
                <span className="flex items-center gap-1 text-xs text-[#708C69]">
                  <Clock size={11} />{recipe.time}
                </span>
              )}
              {recipe.servings && (
                <span className="flex items-center gap-1 text-xs text-[#708C69]">
                  <Users size={11} />{recipe.servings} srv
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
      <div className="flex items-center justify-between border-t border-[#F0EDE6] px-3 py-2">
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#314A2E] hover:text-[#243124]"
        >
          <Pencil size={12} /> Edit recipe
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700"
        >
          <Trash2 size={12} /> Delete
        </button>
      </div>
    </div>
  );
}

function ListRow({
  recipe,
  onOpen,
  onEdit,
  onDelete,
}: {
  recipe: Recipe;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="rounded-xl border border-[#E8E4DC] bg-white overflow-hidden hover:shadow-md transition-shadow">
      <button type="button" onClick={onOpen} className="w-full text-left flex">
        <div className="relative w-24 h-24 shrink-0 bg-[#EDE9E1]">
          {recipe.image ? (
            <Image src={recipe.image} alt={recipe.title} fill sizes="96px" className="object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-[#A9B388]">
              <UtensilsCrossed size={20} />
            </div>
          )}
        </div>
        <div className="flex flex-1 items-center gap-2.5 px-3 py-2.5">
          <div className="w-[3px] shrink-0 self-stretch rounded-sm bg-[#D97442]" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-[#243124] line-clamp-2">{recipe.title}</p>
            {recipe.time && (
              <span className="flex items-center gap-1 mt-1 text-xs text-[#708C69]"><Clock size={11} />{recipe.time}</span>
            )}
          </div>
        </div>
      </button>
      <div className="flex items-center justify-between border-t border-[#F0EDE6] px-3 py-2">
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#314A2E] hover:text-[#243124]">
          <Pencil size={12} /> Edit recipe
        </button>
        <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700">
          <Trash2 size={12} /> Delete
        </button>
      </div>
    </div>
  );
}

function CollectionManager({
  open,
  collections,
  recipes,
  onClose,
  onCreate,
  onRename,
  onDelete,
  onSetRecipes,
}: {
  open: boolean;
  collections: RecipeCollection[];
  recipes: Recipe[];
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
  onRename: (collectionId: string, name: string) => Promise<void>;
  onDelete: (collectionId: string) => Promise<void>;
  onSetRecipes: (collectionId: string, recipeIds: number[]) => Promise<void>;
}) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [membershipEditingId, setMembershipEditingId] = useState<string | null>(null);

  if (!open) return null;

  const activeMembership = collections.find((c) => c.collection_id === membershipEditingId) ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50" />
      <div className="relative z-10 w-full sm:max-w-2xl max-h-[90vh] overflow-auto rounded-t-2xl sm:rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-[#243124]">Manage collections</h3>
          <button onClick={onClose} className="text-[#708C69] hover:text-[#243124]"><X size={18} /></button>
        </div>

        <div className="mb-4 flex gap-2">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New collection name"
            className="flex-1 rounded-lg border border-[#E8E4DC] px-3 py-2 text-sm outline-none focus:border-[#314A2E]"
          />
          <button
            onClick={async () => {
              const name = newName.trim();
              if (!name) return;
              await onCreate(name);
              setNewName('');
            }}
            className="rounded-lg bg-[#314A2E] px-3 py-2 text-sm font-semibold text-white hover:bg-[#243124]"
          >
            <Plus size={14} className="inline mr-1" />Create
          </button>
        </div>

        <div className="space-y-2">
          {collections.map((c) => (
            <div key={c.collection_id} className="rounded-lg border border-[#E8E4DC] p-3">
              {editingId === c.collection_id ? (
                <div className="flex items-center gap-2">
                  <input
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    className="flex-1 rounded-md border border-[#E8E4DC] px-2 py-1.5 text-sm outline-none focus:border-[#314A2E]"
                  />
                  <button
                    onClick={async () => {
                      const name = editingName.trim();
                      if (!name) return;
                      await onRename(c.collection_id, name);
                      setEditingId(null);
                    }}
                    className="rounded-md bg-[#314A2E] px-2 py-1.5 text-xs text-white"
                  >Save</button>
                  <button onClick={() => setEditingId(null)} className="rounded-md border border-[#E8E4DC] px-2 py-1.5 text-xs">Cancel</button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#243124]">{c.collection_name}</p>
                    <p className="text-xs text-[#708C69]">{(c.recipe_ids ?? []).length} recipes</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setMembershipEditingId(c.collection_id);
                      }}
                      className="rounded-md border border-[#E8E4DC] px-2 py-1 text-xs text-[#314A2E]"
                    >Recipes</button>
                    <button
                      onClick={() => {
                        setEditingId(c.collection_id);
                        setEditingName(c.collection_name);
                      }}
                      className="rounded-md border border-[#E8E4DC] px-2 py-1 text-xs"
                    >Rename</button>
                    <button
                      onClick={async () => {
                        await onDelete(c.collection_id);
                        if (membershipEditingId === c.collection_id) setMembershipEditingId(null);
                      }}
                      className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600"
                    >Delete</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>

        {activeMembership && (
          <div className="mt-5 rounded-lg border border-[#E8E4DC] p-3">
            <div className="flex items-center justify-between mb-2">
              <p className="font-semibold text-[#243124]">{activeMembership.collection_name} recipes</p>
              <button onClick={() => setMembershipEditingId(null)} className="text-xs text-[#708C69]">Close</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-auto">
              {recipes.map((r) => {
                const checked = hasRecipeInCollection(activeMembership, r.id);
                return (
                  <button
                    key={r.id}
                    onClick={async () => {
                      const next = new Set(activeMembership.recipe_ids ?? []);
                      const rid = Number(r.id);
                      if (next.has(rid)) next.delete(rid);
                      else next.add(rid);
                      await onSetRecipes(activeMembership.collection_id, Array.from(next));
                    }}
                    className="flex items-center gap-2 rounded-md border border-[#E8E4DC] px-2 py-2 text-left"
                  >
                    <span className={`h-4 w-4 rounded border flex items-center justify-center ${checked ? 'bg-[#314A2E] border-[#314A2E]' : 'border-[#CFC8BD]'}`}>
                      {checked && <Check size={11} className="text-white" />}
                    </span>
                    <span className="text-xs text-[#243124] line-clamp-1">{r.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RecipeEditModal({
  open,
  recipe,
  collections,
  onClose,
  onSave,
}: {
  open: boolean;
  recipe: Recipe | null;
  collections: RecipeCollection[];
  onClose: () => void;
  onSave: (payload: {
    recipeId: string;
    title: string;
    time: string;
    servings: number;
    source: string;
    tags: string[];
    collectionIds: string[];
    steps: string[];
    ingredientRows: EditableIngredientRow[];
    imageFile: File | null;
    removeImage: boolean;
  }) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [servings, setServings] = useState(1);
  const [source, setSource] = useState('');
  const [tags, setTags] = useState('');
  const [selectedCollections, setSelectedCollections] = useState<string[]>([]);
  const [steps, setSteps] = useState<string[]>([]);
  const [ingredientRows, setIngredientRows] = useState<EditableIngredientRow[]>([]);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !recipe) return;
    setTitle(recipe.title ?? '');
    setTime(recipe.time ?? '');
    setServings(recipe.servings ?? 1);
    setSource(recipe.source ?? '');
    setTags((recipe.tags ?? []).join(', '));
    setSelectedCollections(
      collections
        .filter((c) => hasRecipeInCollection(c, recipe.id))
        .map((c) => c.collection_id),
    );
    setSteps(recipe.steps && recipe.steps.length > 0 ? recipe.steps : ['']);
    setIngredientRows(
      recipe.ingredients && recipe.ingredients.length > 0
        ? flattenIngredientsToRows(recipe.ingredients)
        : [{ amount: '', unit: '', ingredient: '', form: '', category: '' }],
    );
    setImagePreview(recipe.image ?? null);
    setImageFile(null);
    setRemoveImage(false);
    setSaveError(null);
  }, [open, recipe, collections]);

  if (!open || !recipe) return null;

  const updateStep = (index: number, value: string) => {
    setSteps((prev) => prev.map((s, i) => (i === index ? value : s)));
  };
  const removeStep = (index: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== index));
  };
  const addStep = () => setSteps((prev) => [...prev, '']);

  const updateIngredientRow = (index: number, patch: Partial<EditableIngredientRow>) => {
    setIngredientRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };
  const removeIngredientRow = (index: number) => {
    setIngredientRows((prev) => prev.filter((_, i) => i !== index));
  };
  const addIngredientRow = () =>
    setIngredientRows((prev) => [...prev, { amount: '', unit: '', ingredient: '', form: '', category: '' }]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50" />
      <div className="relative z-10 w-full sm:max-w-lg max-h-[90vh] overflow-auto rounded-t-2xl sm:rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-[#243124]">Edit recipe</h3>
          <button onClick={onClose} className="text-[#708C69] hover:text-[#243124]"><X size={18} /></button>
        </div>

        {saveError && (
          <div className="mb-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        <div className="space-y-3">
          {/* Image */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#708C69]">Image</p>
            {imagePreview ? (
              <div className="relative mx-auto w-full max-w-xs overflow-hidden rounded-xl border border-[#E8E4DC] bg-[#F5F2EB] aspect-[4/3]">
                <Image src={imagePreview} alt="Recipe" fill className="object-cover" unoptimized />
                <button
                  type="button"
                  onClick={() => {
                    if (imageFile) URL.revokeObjectURL(imagePreview);
                    setImagePreview(null);
                    setImageFile(null);
                    setRemoveImage(true);
                  }}
                  className="absolute right-2 top-2 rounded-full bg-white/90 p-1 text-[#314A2E]"
                  aria-label="Remove image"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#A9B388] bg-[#F7FAF5] px-4 py-6 text-sm font-medium text-[#314A2E] hover:bg-[#F1F7EC]">
                <ImagePlus size={16} /> Upload image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    if (!file) return;
                    setImageFile(file);
                    setImagePreview(URL.createObjectURL(file));
                    setRemoveImage(false);
                  }}
                />
              </label>
            )}
          </div>

          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="w-full rounded-lg border border-[#E8E4DC] px-3 py-2 text-sm outline-none focus:border-[#314A2E]" />
          <div className="grid grid-cols-2 gap-2">
            <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="Time" className="rounded-lg border border-[#E8E4DC] px-3 py-2 text-sm outline-none focus:border-[#314A2E]" />
            <input type="number" min={1} value={servings} onChange={(e) => setServings(Math.max(1, Number(e.target.value) || 1))} placeholder="Servings" className="rounded-lg border border-[#E8E4DC] px-3 py-2 text-sm outline-none focus:border-[#314A2E]" />
          </div>
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Source URL" className="w-full rounded-lg border border-[#E8E4DC] px-3 py-2 text-sm outline-none focus:border-[#314A2E]" />
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Tags (comma separated)" className="w-full rounded-lg border border-[#E8E4DC] px-3 py-2 text-sm outline-none focus:border-[#314A2E]" />

          {/* Ingredients */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#708C69]">Ingredients</p>
              <button onClick={addIngredientRow} className="inline-flex items-center gap-1 text-xs font-medium text-[#314A2E] hover:text-[#243124]">
                <Plus size={12} /> Add ingredient
              </button>
            </div>
            <div className="space-y-2 max-h-56 overflow-auto pr-1">
              {ingredientRows.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1.6fr_1fr_auto] gap-1.5 items-center">
                  <input value={row.amount} onChange={(e) => updateIngredientRow(i, { amount: e.target.value })} placeholder="Amt" className="rounded-md border border-[#E8E4DC] px-2 py-1.5 text-xs outline-none focus:border-[#314A2E]" />
                  <input value={row.unit} onChange={(e) => updateIngredientRow(i, { unit: e.target.value })} placeholder="Unit" className="rounded-md border border-[#E8E4DC] px-2 py-1.5 text-xs outline-none focus:border-[#314A2E]" />
                  <input value={row.ingredient} onChange={(e) => updateIngredientRow(i, { ingredient: e.target.value })} placeholder="Ingredient" className="rounded-md border border-[#E8E4DC] px-2 py-1.5 text-xs outline-none focus:border-[#314A2E]" />
                  <input value={row.form} onChange={(e) => updateIngredientRow(i, { form: e.target.value })} placeholder="Form" className="rounded-md border border-[#E8E4DC] px-2 py-1.5 text-xs outline-none focus:border-[#314A2E]" />
                  <button onClick={() => removeIngredientRow(i)} aria-label="Remove ingredient" className="flex h-7 w-7 items-center justify-center rounded-md text-[#708C69] hover:bg-red-50 hover:text-red-500">
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Steps */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#708C69]">Steps</p>
              <button onClick={addStep} className="inline-flex items-center gap-1 text-xs font-medium text-[#314A2E] hover:text-[#243124]">
                <Plus size={12} /> Add step
              </button>
            </div>
            <div className="space-y-2 max-h-56 overflow-auto pr-1">
              {steps.map((step, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <span className="mt-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#F5F2EB] text-[10px] font-bold text-[#708C69]">{i + 1}</span>
                  <textarea
                    value={step}
                    onChange={(e) => updateStep(i, e.target.value)}
                    rows={2}
                    placeholder={`Step ${i + 1}`}
                    className="w-full resize-none rounded-md border border-[#E8E4DC] px-2 py-1.5 text-xs outline-none focus:border-[#314A2E]"
                  />
                  <button onClick={() => removeStep(i)} aria-label="Remove step" className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#708C69] hover:bg-red-50 hover:text-red-500">
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#708C69]">Collections</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-auto">
              {collections.map((c) => {
                const checked = selectedCollections.includes(c.collection_id);
                return (
                  <button
                    key={c.collection_id}
                    onClick={() => {
                      setSelectedCollections((prev) =>
                        prev.includes(c.collection_id)
                          ? prev.filter((id) => id !== c.collection_id)
                          : [...prev, c.collection_id],
                      );
                    }}
                    className="flex items-center gap-2 rounded-md border border-[#E8E4DC] px-2 py-2 text-left"
                  >
                    <span className={`h-4 w-4 rounded border flex items-center justify-center ${checked ? 'bg-[#314A2E] border-[#314A2E]' : 'border-[#CFC8BD]'}`}>
                      {checked && <Check size={11} className="text-white" />}
                    </span>
                    <span className="text-xs text-[#243124] line-clamp-1">{c.collection_name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            onClick={async () => {
              setSaving(true);
              setSaveError(null);
              try {
                await onSave({
                  recipeId: recipe.id,
                  title: title.trim(),
                  time: time.trim(),
                  servings,
                  source: source.trim(),
                  tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
                  collectionIds: selectedCollections,
                  steps: steps.map((s) => s.trim()).filter(Boolean),
                  ingredientRows,
                  imageFile,
                  removeImage,
                });
                onClose();
              } catch (err: any) {
                setSaveError(err?.message || 'Could not save the recipe. Please try again.');
              } finally {
                setSaving(false);
              }
            }}
            disabled={saving}
            className="w-full rounded-lg bg-[#314A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#243124] disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
}


export default function RecipesClient() {
  return (
    <Suspense fallback={null}>
      <RecipesClientContent />
    </Suspense>
  );
}

function RecipesClientContent() {
  const searchParams = useSearchParams();
  const initialCollectionFromUrl = searchParams.get('collection') ?? 'all';

  const supabase = createBrowserSupabase();
  const { recipes, setRecipes, collections, setCollections, setPlannedRecipes, refreshRecipes, refreshCollections, openAddRecipe: openAddRecipeModal } = useAppData();

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortMode>('recent');
  const [view, setView] = useState<ViewMode>('grid');
  const [selectedFilter, setSelectedFilter] = useState<string>(initialCollectionFromUrl);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [collectionsOpen, setCollectionsOpen] = useState(false);

  useEffect(() => {
    void refreshRecipes();
    void refreshCollections();
  }, [refreshRecipes, refreshCollections]);

  const openAddRecipe = () => {
    openAddRecipeModal();
  };

  const collectionMap = useMemo(() => new Map(collections.map((c) => [c.collection_id, c])), [collections]);

  const collectionChips = useMemo(
    () => [
      { id: 'all', name: 'All collections' },
      ...collections.map((c) => ({ id: c.collection_id, name: c.collection_name })),
      { id: 'favorites', name: 'Favorites' },
    ],
    [collections],
  );

  const applySearch = (list: Recipe[]) => {
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter((r) => {
      if (r.title.toLowerCase().includes(q)) return true;
      if (r.tags?.some((t) => t.toLowerCase().includes(q))) return true;
      const flatIngredients = (r.ingredients ?? []).flatMap((ing: any) => (ing.items ? ing.items : [ing]));
      return flatIngredients.some((ing: any) => String(ing.ingredient ?? '').toLowerCase().includes(q));
    });
  };

  const applySort = (list: Recipe[]) => {
    const next = [...list];
    if (sort === 'alpha') next.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'rating') next.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    else next.sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
    return next;
  };

  const filteredRecipes = useMemo(() => {
    let list = [...recipes];
    if (selectedFilter === 'favorites') {
      list = list.filter((r) => (r.rating ?? 0) > 0);
    } else if (selectedFilter !== 'all') {
      const coll = collectionMap.get(selectedFilter);
      const ids = new Set((coll?.recipe_ids ?? []).map(String));
      list = list.filter((r) => ids.has(r.id));
    }
    return applySort(applySearch(list));
  }, [recipes, search, sort, selectedFilter, collectionMap]);

  const grouped = useMemo(() => {
    if (selectedFilter !== 'all') return [] as Array<{ id: string; title: string; recipes: Recipe[] }>;

    const sections: Array<{ id: string; title: string; recipes: Recipe[] }> = [];
    const used = new Set<string>();

    for (const c of collections) {
      const ids = new Set((c.recipe_ids ?? []).map(String));
      const rs = applySort(applySearch(recipes.filter((r) => ids.has(r.id))));
      if (rs.length > 0) {
        rs.forEach((r) => used.add(r.id));
        sections.push({ id: c.collection_id, title: c.collection_name, recipes: rs });
      }
    }

    const uncategorized = applySort(applySearch(recipes.filter((r) => !used.has(r.id))));
    if (uncategorized.length > 0) {
      sections.push({ id: 'uncategorized', title: 'Uncategorized', recipes: uncategorized });
    }

    return sections;
  }, [selectedFilter, collections, recipes, search, sort]);

  const saveCollectionRecipes = async (collectionId: string, recipeIds: number[]) => {
    const { error } = await supabase
      .from('recipe_collections')
      .update({ recipe_ids: recipeIds })
      .eq('collection_id', collectionId);
    if (!error) {
      setCollections((prev) => prev.map((c) => (c.collection_id === collectionId ? { ...c, recipe_ids: recipeIds } : c)));
    }
  };

  const createCollection = async (name: string) => {
    const { data: userData } = await supabase.auth.getUser();
    const email = userData.user?.email?.toLowerCase().trim();
    if (!email) return;

    const profile = await getOrCreateAppUser(supabase, email);
    if (!profile) return;

    const { data, error } = await supabase
      .from('recipe_collections')
      .insert({ collection_name: name, app_user_id: profile.appUserId, recipe_ids: [] })
      .select('*')
      .single();

    if (!error && data) setCollections((prev) => [...prev, data as RecipeCollection]);
  };

  const renameCollection = async (collectionId: string, name: string) => {
    const { error } = await supabase
      .from('recipe_collections')
      .update({ collection_name: name })
      .eq('collection_id', collectionId);
    if (!error) {
      setCollections((prev) => prev.map((c) => (c.collection_id === collectionId ? { ...c, collection_name: name } : c)));
    }
  };

  const deleteCollection = async (collectionId: string) => {
    const { error } = await supabase.from('recipe_collections').delete().eq('collection_id', collectionId);
    if (!error) {
      setCollections((prev) => prev.filter((c) => c.collection_id !== collectionId));
      if (selectedFilter === collectionId) setSelectedFilter('all');
    }
  };

  const deleteRecipe = async (recipe: Recipe) => {
    const confirmed = window.confirm(`Delete "${recipe.title}"? This cannot be undone.`);
    if (!confirmed) return;

    const recipeIdNum = Number(recipe.id);

    // Remove dependents first (foreign key constraints), then the recipe itself.
    await supabase.from('planned_recipes').delete().eq('recipe_id', recipeIdNum);
    await supabase.from('recipe_ingredients').delete().eq('recipe_id', recipeIdNum);
    const { error } = await supabase.from('recipes').delete().eq('recipe_id', recipeIdNum);

    if (error) {
      window.alert('Could not delete the recipe. Please try again.');
      return;
    }

    setRecipes((prev) => prev.filter((r) => r.id !== recipe.id));
    setCollections((prev) => prev.map((c) => ({ ...c, recipe_ids: (c.recipe_ids ?? []).filter((id) => id !== recipeIdNum) })));
    setPlannedRecipes((prev) => prev.filter((p) => p.recipe_id !== recipe.id));
    setSelectedRecipe((prev) => (prev?.id === recipe.id ? null : prev));
    setEditingRecipe((prev) => (prev?.id === recipe.id ? null : prev));
  };

  const saveRecipe = async (payload: {
    recipeId: string;
    title: string;
    time: string;
    servings: number;
    source: string;
    tags: string[];
    collectionIds: string[];
    steps: string[];
    ingredientRows: EditableIngredientRow[];
    imageFile: File | null;
    removeImage: boolean;
  }) => {
    const recipeIdNum = Number(payload.recipeId);

    const { error } = await supabase
      .from('recipes')
      .update({
        title: payload.title,
        time: payload.time,
        servings: payload.servings,
        source: payload.source || null,
        tags: payload.tags,
        steps: payload.steps,
        updated_at: new Date().toISOString(),
      })
      .eq('recipe_id', recipeIdNum);

    if (error) {
      throw new Error('Could not save the recipe details. Please try again.');
    }

    let imageUrl: string | null | undefined;

    if (payload.imageFile) {
      const { data: authData } = await supabase.auth.getUser();
      const email = authData.user?.email?.toLowerCase().trim();
      const profile = email ? await getOrCreateAppUser(supabase, email) : null;

      if (!profile) {
        throw new Error('Could not verify your account to upload the image.');
      }

      const uploadData = await uploadRecipeImage(
        supabase,
        payload.imageFile,
        slugify(payload.title) || `recipe-${recipeIdNum}`,
        profile.appUserId,
      );

      if (!uploadData) {
        throw new Error('Could not upload the recipe image.');
      }

      imageUrl = uploadData.publicUrl;
      const { error: imageError } = await supabase
        .from('recipes')
        .update({ image_url: uploadData.publicUrl, image_path: uploadData.path, image_filename: uploadData.filename })
        .eq('recipe_id', recipeIdNum);

      if (imageError) {
        throw new Error('The recipe was saved, but the image could not be updated.');
      }
    } else if (payload.removeImage) {
      imageUrl = null;
      const { error: imageError } = await supabase
        .from('recipes')
        .update({ image_url: null, image_path: null, image_filename: null })
        .eq('recipe_id', recipeIdNum);

      if (imageError) {
        throw new Error('The recipe was saved, but the image could not be removed.');
      }
    }

    const groupedIngredients = groupIngredientRows(payload.ingredientRows);
    await replaceRecipeIngredients(supabase, recipeIdNum, groupedIngredients);

    setRecipes((prev) =>
      prev.map((r) =>
        r.id === payload.recipeId
          ? {
              ...r,
              title: payload.title,
              time: payload.time,
              servings: payload.servings,
              source: payload.source || undefined,
              tags: payload.tags,
              steps: payload.steps,
              ingredients: groupedIngredients,
              image: imageUrl === null ? undefined : imageUrl ?? r.image,
            }
          : r,
      ),
    );

    for (const c of collections) {
      const has = (c.recipe_ids ?? []).includes(recipeIdNum);
      const shouldHave = payload.collectionIds.includes(c.collection_id);
      if (has === shouldHave) continue;
      const nextIds = shouldHave
        ? Array.from(new Set([...(c.recipe_ids ?? []), recipeIdNum]))
        : (c.recipe_ids ?? []).filter((id) => id !== recipeIdNum);
      await saveCollectionRecipes(c.collection_id, nextIds);
    }
  };

  const sortLabel = SORT_OPTIONS.find((o) => o.value === sort)?.label;

  return (
    <>
      <div className="mx-auto w-full" style={{ maxWidth: 1320 }}>
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#314A2E]">Recipes</h1>
            <p className="mt-1 text-sm text-[#708C69]">Your recipes by collections.</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={openAddRecipe} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-[#314A2E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#243124] transition-all">
              <Plus size={15} />
              <span className="hidden sm:inline">Add Recipe</span>
              <span className="sm:hidden">Add</span>
            </button>
            <button
              onClick={() => setCollectionsOpen(true)}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E8E4DC] bg-white px-3 py-2.5 text-sm font-semibold text-[#314A2E] hover:border-[#314A2E]"
            >
              <FolderCog size={15} /> Collections
            </button>
          </div>
        </div>

        <div className="mb-3.5 flex items-center gap-2.5 rounded-xl border border-[#E8E4DC] bg-white px-3.5 py-2.5 shadow-[0_1px_4px_rgba(36,49,36,0.05)]">
          <Search size={16} className="shrink-0 text-[#A9B388]" />
          <input
            className="flex-1 bg-transparent text-sm text-[#243124] placeholder:text-[#B0AAA0] outline-none"
            placeholder="Search recipes or ingredients..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')} className="text-[#A9B388] hover:text-[#708C69]"><X size={15} /></button>
          )}
        </div>

        <div className="mb-3.5 flex gap-2 overflow-x-auto pb-1 -mx-5 px-5 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible">
          {collectionChips.map((chip) => (
            <button
              key={chip.id}
              onClick={() => setSelectedFilter(chip.id)}
              className={[
                'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                selectedFilter === chip.id
                  ? 'bg-[#314A2E] border-[#314A2E] text-white'
                  : 'bg-white border-[#E8E4DC] text-[#243124] hover:border-[#314A2E]',
              ].join(' ')}
            >
              {chip.id !== 'all' && chip.id !== 'favorites' && <BookOpen size={11} className="inline mr-1" />}
              {chip.id === 'favorites' && <Star size={11} className="inline mr-1" />}
              {chip.name}
            </button>
          ))}
        </div>

        <div className="mb-5 flex items-center gap-2">
          <button
            onClick={() => {
              const idx = SORT_OPTIONS.findIndex((o) => o.value === sort);
              setSort(SORT_OPTIONS[(idx + 1) % SORT_OPTIONS.length].value);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#E8E4DC] bg-white px-3 py-1.5 text-xs font-medium text-[#243124] hover:border-[#314A2E] transition-colors"
          >
            Sort: <span className="font-semibold">{sortLabel}</span>
          </button>
          <span className="flex-1 text-right text-xs text-[#A9B388]">{filteredRecipes.length} {filteredRecipes.length === 1 ? 'recipe' : 'recipes'}</span>
          <div className="flex overflow-hidden rounded-lg border border-[#E8E4DC] bg-white">
            {(['grid', 'list'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={['px-2.5 py-1.5 text-xs transition-colors', view === v ? 'bg-[#F0EDE6] text-[#314A2E]' : 'text-[#A9B388]'].join(' ')}
              >
                {v === 'grid' ? '[]' : '='}
              </button>
            ))}
          </div>
        </div>

        {recipes.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <UtensilsCrossed size={48} className="text-[#C5BFB6]" />
            <p className="text-lg font-semibold text-[#243124]">Your cookbook is empty.</p>
            <p className="text-sm text-[#708C69] max-w-xs">Import your first recipe and start building your collection.</p>
          </div>
        ) : selectedFilter === 'all' && !search.trim() ? (
          <div className="space-y-7">
            {grouped.map((section) => (
              <section key={section.id}>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base sm:text-lg font-bold text-[#243124]">{section.title}</h2>
                  <span className="text-xs text-[#A9B388]">{section.recipes.length} {section.recipes.length === 1 ? 'recipe' : 'recipes'}</span>
                </div>
                {view === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    {section.recipes.map((r) => (
                      <RecipeCard key={`${section.id}-${r.id}`} recipe={r} onOpen={() => setSelectedRecipe(r)} onEdit={() => setEditingRecipe(r)} onDelete={() => deleteRecipe(r)} />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {section.recipes.map((r) => (
                      <ListRow key={`${section.id}-${r.id}`} recipe={r} onOpen={() => setSelectedRecipe(r)} onEdit={() => setEditingRecipe(r)} onDelete={() => deleteRecipe(r)} />
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : filteredRecipes.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <Search size={40} className="text-[#C5BFB6]" />
            <p className="text-lg font-semibold text-[#243124]">No recipes found.</p>
            <p className="text-sm text-[#708C69]">Try a different search or collection filter.</p>
          </div>
        ) : view === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {filteredRecipes.map((r) => (
              <RecipeCard key={r.id} recipe={r} onOpen={() => setSelectedRecipe(r)} onEdit={() => setEditingRecipe(r)} onDelete={() => deleteRecipe(r)} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {filteredRecipes.map((r) => (
              <ListRow key={r.id} recipe={r} onOpen={() => setSelectedRecipe(r)} onEdit={() => setEditingRecipe(r)} onDelete={() => deleteRecipe(r)} />
            ))}
          </div>
        )}
      </div>

      <CollectionManager
        open={collectionsOpen}
        collections={collections}
        recipes={recipes}
        onClose={() => setCollectionsOpen(false)}
        onCreate={createCollection}
        onRename={renameCollection}
        onDelete={deleteCollection}
        onSetRecipes={saveCollectionRecipes}
      />

      <RecipeEditModal
        open={Boolean(editingRecipe)}
        recipe={editingRecipe}
        collections={collections}
        onClose={() => setEditingRecipe(null)}
        onSave={saveRecipe}
      />

      {selectedRecipe && (
        <RecipeModal
          recipe={selectedRecipe}
          onClose={() => setSelectedRecipe(null)}
          onChanged={(updated) => {
            setRecipes((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
            setSelectedRecipe((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
          }}
        />
      )}
    </>
  );
}
