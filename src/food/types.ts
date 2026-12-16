/*
  The food list's shapes, shared by the calculator, the import checks and the
  food reader. They mirror the tables in supabase/migrations/*_food_list.sql.
  Every number is per 100 g, or per 100 ml when per is 'ml'.
  null means unknown. It is never read as zero.
*/

export type FoodKind = 'dish' | 'raw' | 'packaged' | 'restaurant'
export type FoodPlace = 'home' | 'restaurant' | 'street' | 'packaged' | 'any'
export type FoodPer = 'g' | 'ml'
export type FoodBasis = 'cooked' | 'raw' | 'as_sold' | 'flour'
export type Grade = 'A' | 'B' | 'C' | 'D' | 'E'
export type NameLang = 'en' | 'hi' | 'pa' | 'ur' | 'hinglish' | 'brand'

export const KINDS: FoodKind[] = ['dish', 'raw', 'packaged', 'restaurant']
export const PLACES: FoodPlace[] = ['home', 'restaurant', 'street', 'packaged', 'any']
export const PERS: FoodPer[] = ['g', 'ml']
export const BASES: FoodBasis[] = ['cooked', 'raw', 'as_sold', 'flour']
export const GRADES: Grade[] = ['A', 'B', 'C', 'D', 'E']
export const LANGS: NameLang[] = ['en', 'hi', 'pa', 'ur', 'hinglish', 'brand']

/** The numbers a food carries, per 100 g or 100 ml. */
export const NUTRIENTS = [
  'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'added_sugar_g', 'sat_fat_g', 'sodium_mg', 'alcohol_g', 'caffeine_mg',
] as const
export type Nutrient = (typeof NUTRIENTS)[number]

export interface Food extends Record<Nutrient, number | null> {
  id: string
  name: string
  name_local: string | null
  kind: FoodKind
  place: FoodPlace
  per: FoodPer
  basis: FoodBasis | null
  g_per_ml: number | null      // grams one ml weighs; lets grams and ml convert
  processing: 1 | 2 | 3 | 4 | null
  source: string
  grade: Grade
  checked: boolean
  note: string | null
}

export interface FoodName { food_id: string; name: string; lang: NameLang }

export interface FoodPortion {
  food_id: string
  unit: string        // "slice", "pack", "katori"
  label: string       // "1 slice (25 g)"
  amount: number      // grams, or ml when the food is per ml
  is_default: boolean
  source: string | null
  note: string | null
}
