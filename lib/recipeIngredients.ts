import type { SupabaseClient } from '@supabase/supabase-js';
import type { Ingredient, IngredientCategory } from './types';

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function parseEquivalentMeasures(equivalentMeasures: string | null | undefined): {
  cups: string | null;
  g: string | null;
  ml: string | null;
  tbsp: string | null;
  tsp: string | null;
} {
  const result = {
    cups: null as string | null,
    g: null as string | null,
    ml: null as string | null,
    tbsp: null as string | null,
    tsp: null as string | null,
  };

  if (!equivalentMeasures) return result;

  equivalentMeasures
    .split('/')
    .map((part) => part.trim())
    .forEach((part) => {
      if (!part || part === 'null') return;
      const match = part.match(/^([\d.]+)\s*(.+)$/);
      if (!match) return;

      const [, value, unitRaw] = match;
      const unit = unitRaw.toLowerCase();
      if (unit.includes('cup')) result.cups = value;
      else if (unit === 'g') result.g = value;
      else if (unit === 'ml') result.ml = value;
      else if (unit === 'tbsp') result.tbsp = value;
      else if (unit === 'tsp') result.tsp = value;
    });

  return result;
}

export async function uploadRecipeImage(
  supabase: SupabaseClient,
  imageFile: File,
  recipeIdText: string,
  appUserId: string,
): Promise<{ publicUrl: string; path: string; filename: string } | null> {
  const safeBase = slugify(recipeIdText) || `recipe-${Date.now()}`;
  const extension = imageFile.name.includes('.') ? imageFile.name.split('.').pop() : 'jpg';
  const fileName = `${safeBase}_${appUserId}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from('recipe-images')
    .upload(fileName, imageFile, {
      contentType: imageFile.type || 'image/jpeg',
      upsert: true,
    });

  if (uploadError) return null;

  const { data } = supabase.storage.from('recipe-images').getPublicUrl(fileName);
  return {
    publicUrl: data.publicUrl,
    path: `recipe-images/${fileName}`,
    filename: fileName,
  };
}

export function flattenIngredientsForInsert(ings: any[]): any[] {
  if (!Array.isArray(ings) || ings.length === 0) return [];

  if (ings[0] && 'items' in ings[0] && Array.isArray(ings[0].items)) {
    return (ings as Array<{ category: string; items: any[] }>).flatMap((group) =>
      group.items.map((item) => ({ ...item, category: group.category })),
    );
  }

  return ings;
}

export async function insertRecipeIngredient(supabase: SupabaseClient, recipeId: number, ingredientData: any): Promise<void> {
  const ingredientName = String(ingredientData.ingredient ?? '').trim();
  if (!ingredientName) return;

  let ingredientId: number | null = null;

  const { data: existingIngredient } = await supabase
    .from('ingredient_grocery_list_category')
    .select('ingredient_id')
    .eq('name', ingredientName)
    .maybeSingle();

  if (existingIngredient?.ingredient_id) {
    ingredientId = existingIngredient.ingredient_id;
  } else {
    const { data: newIngredient, error: insertIngredientError } = await supabase
      .from('ingredient_grocery_list_category')
      .insert({
        name: ingredientName,
        category_grocery: ingredientData.groceryCategory || ingredientData.grocery_category || null,
      })
      .select('ingredient_id')
      .single();

    if (insertIngredientError || !newIngredient?.ingredient_id) {
      throw new Error('Failed to create ingredient category row.');
    }

    ingredientId = newIngredient.ingredient_id;
  }

  const conversions = parseEquivalentMeasures(ingredientData.equivalentMeasures ?? null);
  const amountRaw = ingredientData.amount;
  const amountNum = typeof amountRaw === 'number' ? amountRaw : Number.parseFloat(String(amountRaw));

  const nutrition = ingredientData.nutrition
    ? {
        calories: ingredientData.nutrition.calories || 0,
        protein_g: ingredientData.nutrition.protein || ingredientData.nutrition.protein_g || 0,
        fat_g: ingredientData.nutrition.fat || ingredientData.nutrition.fat_g || 0,
        carbs_g: ingredientData.nutrition.carbs || ingredientData.nutrition.carbs_g || 0,
      }
    : null;

  const { error: recipeIngredientError } = await supabase.from('recipe_ingredients').insert({
    recipe_id: recipeId,
    ingredient_id: ingredientId,
    ingredient_name: ingredientName,
    quantity: Number.isFinite(amountNum) ? amountNum : null,
    unit_name: ingredientData.unit || null,
    form: ingredientData.form && ingredientData.form !== 'null' ? ingredientData.form : null,
    to_cups: conversions.cups,
    to_g: conversions.g,
    to_ml: conversions.ml,
    to_tbsp: conversions.tbsp,
    to_tsp: conversions.tsp,
    nutrition_per_quantity: nutrition,
    category_ingredient_in_recipe_screen: ingredientData.category || null,
    Steps: Array.isArray(ingredientData.steps) ? ingredientData.steps : null,
  });

  if (recipeIngredientError) {
    throw new Error('Failed to insert recipe ingredient row.');
  }
}

/** Deletes all recipe_ingredients rows for a recipe and re-inserts the given list — used when editing a recipe's ingredients. */
export async function replaceRecipeIngredients(supabase: SupabaseClient, recipeId: number, ingredients: any[]): Promise<void> {
  const { error: deleteError } = await supabase.from('recipe_ingredients').delete().eq('recipe_id', recipeId);
  if (deleteError) {
    throw new Error('Failed to clear the existing ingredients.');
  }

  const flat = flattenIngredientsForInsert(ingredients);
  for (const ingredientData of flat) {
    await insertRecipeIngredient(supabase, recipeId, ingredientData);
  }
}

export interface EditableIngredientRow {
  amount: string;
  unit: string;
  ingredient: string;
  form: string;
  category: string;
}

/** Flattens a recipe's (possibly categorized) ingredients into editable rows, keeping each item's category label. */
export function flattenIngredientsToRows(ingredients: Ingredient[] | IngredientCategory[]): EditableIngredientRow[] {
  if (!ingredients || ingredients.length === 0) return [];

  if ('category' in ingredients[0] && 'items' in (ingredients[0] as IngredientCategory)) {
    return (ingredients as IngredientCategory[]).flatMap((g) =>
      g.items.map((item) => ({
        amount: item.amount != null ? String(item.amount) : '',
        unit: item.unit ?? '',
        ingredient: item.ingredient ?? '',
        form: item.form ?? '',
        category: g.category ?? '',
      })),
    );
  }

  return (ingredients as Ingredient[]).map((item) => ({
    amount: item.amount != null ? String(item.amount) : '',
    unit: item.unit ?? '',
    ingredient: item.ingredient ?? '',
    form: item.form ?? '',
    category: '',
  }));
}

/** Groups editable rows back into the flat or categorized Ingredient shape, dropping rows without a name. */
export function groupIngredientRows(rows: EditableIngredientRow[]): Ingredient[] | IngredientCategory[] {
  const cleaned = rows.filter((r) => r.ingredient.trim().length > 0);
  const hasCategories = cleaned.some((r) => r.category.trim().length > 0);

  if (!hasCategories) {
    return cleaned.map((r) => ({ amount: r.amount, unit: r.unit, ingredient: r.ingredient, form: r.form }));
  }

  const order: string[] = [];
  const map = new Map<string, Ingredient[]>();
  cleaned.forEach((r) => {
    const key = r.category.trim() || 'Other';
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push({ amount: r.amount, unit: r.unit, ingredient: r.ingredient, form: r.form });
  });

  return order.map((category) => ({ category, items: map.get(category)! }));
}
