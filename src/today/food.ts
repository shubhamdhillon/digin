/* Off-plan food, grouped. Estimates only, so every line that uses them says "about". */
import type { FoodCat, FoodNote, Size } from './log'

export interface Cat {
  id: FoodCat
  label: string      // shown on the picker
  short: string      // "Had pizza instead"
  examples: string
  icon: 'pizza' | 'hamburger' | 'popcorn' | 'cake' | 'package' | 'beer-bottle' | 'bowl-steam' | 'fork-knife' | 'cooking-pot' | 'orange-slice'
  color: string
  kcal: [number, number, number]
  swap: string       // the closest thing that fits, if he hasn't eaten yet
  pick?: false       // only set by the food reader, never offered in the quick picks
}

export const CATS: Cat[] = [
  { id: 'home', label: 'Home food', short: 'home food', examples: 'Roti, dal, sabzi, rice', icon: 'cooking-pot', color: '#F0428A', kcal: [250, 450, 700], swap: 'One roti less and more sabzi.', pick: false },
  { id: 'fruit', label: 'Fruit or nuts', short: 'fruit', examples: 'Fruit, salad, nuts', icon: 'orange-slice', color: '#2FB344', kcal: [80, 150, 300], swap: 'A small handful is plenty.', pick: false },
  { id: 'pizza', label: 'Pizza or pasta', short: 'pizza', examples: 'Pizza, pasta, garlic bread', icon: 'pizza', color: '#F2643A', kcal: [300, 700, 1100], swap: 'Two slices with a salad is the smaller version.' },
  { id: 'burger', label: 'Burger or roll', short: 'a burger', examples: 'Burgers, rolls, sandwiches', icon: 'hamburger', color: '#E0913A', kcal: [300, 550, 850], swap: 'Skip the fries and the drink. That halves it.' },
  { id: 'fried', label: 'Fried snacks', short: 'fried snacks', examples: 'Samosa, pakora, fries, chips', icon: 'popcorn', color: '#F5A524', kcal: [200, 400, 650], swap: 'Roasted chana scratches the same itch.' },
  { id: 'sweets', label: 'Sweets', short: 'sweets', examples: 'Mithai, cake, ice cream', icon: 'cake', color: '#F0428A', kcal: [200, 400, 650], swap: 'One piece, slowly, after a meal. Not on an empty stomach.' },
  { id: 'packaged', label: 'Packaged', short: 'packaged snacks', examples: 'Biscuits, namkeen, noodles', icon: 'package', color: '#C98A4E', kcal: [150, 300, 500], swap: 'Take a few out and put the pack away.' },
  { id: 'drinks', label: 'Drinks', short: 'a drink', examples: 'Cold drink, shake, alcohol', icon: 'beer-bottle', color: '#3DA2FF', kcal: [150, 300, 500], swap: 'A diet drink or soda water gives you the fizz.' },
  { id: 'takeaway', label: 'Takeaway', short: 'takeaway', examples: 'Biryani, Chinese, a restaurant meal', icon: 'bowl-steam', color: '#1AB18E', kcal: [450, 800, 1200], swap: 'Order one dish and share it. Half portions add up fast.' },
  { id: 'other', label: 'Something else', short: 'something else', examples: 'Anything not listed', icon: 'fork-knife', color: '#A19FAB', kcal: [200, 400, 700], swap: 'A smaller plate is the easiest win.' },
]

export const SIZES: { id: Size; label: string }[] = [
  { id: 0, label: 'A little' },
  { id: 1, label: 'A normal plate' },
  { id: 2, label: 'A lot' },
]

export const catOf = (id: FoodCat) => CATS.find(c => c.id === id) ?? CATS[CATS.length - 1]
/** The categories offered as quick picks when the reader can't be reached. */
export const PICKS = CATS.filter(c => c.pick !== false)
export const kcalOf = (id: FoodCat, size: Size) => catOf(id).kcal[size]

/** What to call a logged food: its own name, his words while it's still being worked out, or its group. */
export function foodName(x: FoodNote & { cat?: FoodCat }): string {
  if (x.name) return x.name
  if (x.pending) {
    const t = (x.text ?? '').trim()
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Voice note'
  }
  return catOf(x.cat ?? 'other').label
}
/** The stand-in number for food nobody could read: a normal plate of "something else". */
export const UNKNOWN_KCAL = 400
