// Closet sections: where each kind of piece lives and how it is shown.
// kind: 'rail' = hangs on a rail, 'shelf' = folded stacks, 'rack' = a row (shoes, bags).
export const SECTIONS = [
  { key: 'coats', label: 'Coats & jackets', short: 'Coats', noun: 'jacket', kind: 'rail', hang: 118, role: 'outer' },
  { key: 'tops', label: 'Shirts & tops', short: 'Tops', noun: 'top', kind: 'rail', hang: 76, role: 'top' },
  { key: 'dresses', label: 'Dresses', short: 'Dresses', noun: 'dress', kind: 'rail', hang: 114, role: 'dress' },
  { key: 'trousers', label: 'Trousers & skirts', short: 'Trousers', noun: 'trousers', kind: 'rail', hang: 114, role: 'bottom' },
  { key: 'knits', label: 'Knits', short: 'Knits', noun: 'knit', kind: 'shelf', role: 'top' },
  { key: 'denim', label: 'Denim', short: 'Denim', noun: 'jeans', kind: 'shelf', role: 'bottom' },
  { key: 'tees', label: 'Tees', short: 'Tees', noun: 'tee', kind: 'shelf', role: 'top' },
  { key: 'shoes', label: 'Shoes', short: 'Shoes', noun: 'shoes', kind: 'rack', role: 'shoes' },
  { key: 'extras', label: 'Bags & accessories', short: 'Extras', noun: 'accessory', kind: 'rack', role: 'extra' }
];

export const SECTION = Object.fromEntries(SECTIONS.map((s) => [s.key, s]));

export const OUT_REASONS = ['Worn today', 'In the laundry', 'Dry cleaner', 'Lent out'];

export const SEASONS = ['Spring', 'Summer', 'Fall', 'Winter'];

export const OCCASIONS = ['Casual', 'Work', 'Dinner'];
