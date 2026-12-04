// Local cache of item -> { category, location } so repeat items never cost a Gemini call.

const STORAGE_KEY = 'smartlist_category_map';

export const INITIAL_CATEGORY_MAP = {
  milk: { category: 'Dairy & Eggs', location: 'Supermarché' },
  cheese: { category: 'Dairy & Eggs', location: 'Supermarché' },
  egg: { category: 'Dairy & Eggs', location: 'Primeur' },
  yogurt: { category: 'Dairy & Eggs', location: 'Supermarché' },
  butter: { category: 'Dairy & Eggs', location: 'Supermarché' },
  bread: { category: 'Bakery', location: 'Boulangerie' },
  croissant: { category: 'Bakery', location: 'Boulangerie' },
  bagel: { category: 'Bakery', location: 'Boulangerie' },
  apple: { category: 'Produce', location: 'Primeur' },
  banana: { category: 'Produce', location: 'Primeur' },
  berry: { category: 'Produce', location: 'Primeur' },
  spinach: { category: 'Produce', location: 'Primeur' },
  tomato: { category: 'Produce', location: 'Primeur' },
  avocado: { category: 'Produce', location: 'Primeur' },
  steak: { category: 'Meat & Seafood', location: 'Boucherie' },
  chicken: { category: 'Meat & Seafood', location: 'Boucherie' },
  salmon: { category: 'Meat & Seafood', location: 'Boucherie' },
  shrimp: { category: 'Meat & Seafood', location: 'Boucherie' },
  paper: { category: 'Household', location: 'Supermarché' },
  napkin: { category: 'Household', location: 'Supermarché' },
  soap: { category: 'Household', location: 'Supermarché' },
  shampoo: { category: 'Household', location: 'Supermarché' },
  pasta: { category: 'Pantry', location: 'Épicerie' },
  sauce: { category: 'Pantry', location: 'Épicerie' },
  rice: { category: 'Pantry', location: 'Épicerie' },
  cereal: { category: 'Pantry', location: 'Épicerie' },
  coffee: { category: 'Pantry', location: 'Épicerie' }
};

const readCached = () => {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    return cached ? JSON.parse(cached) : {};
  } catch (e) {
    console.error('Failed to parse cached category map', e);
    return {};
  }
};

export const getCategoryMap = () => ({ ...INITIAL_CATEGORY_MAP, ...readCached() });

export const saveToCategoryMap = (key, value) => {
  const map = readCached();
  map[key] = value;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (e) {
    console.error('Failed to save category map', e);
  }
};

// Returns the cached { category, location } for an item name, or null.
export const lookupCategory = (name) => {
  const lowerName = name.toLowerCase();
  const map = getCategoryMap();
  if (map[lowerName]) return map[lowerName];
  const matchedKey = Object.keys(map).find((key) => lowerName.includes(key));
  return matchedKey ? map[matchedKey] : null;
};
