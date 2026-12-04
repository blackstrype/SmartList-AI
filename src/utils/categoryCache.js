// Local cache of item -> { category, location } learned from Gemini, so repeat
// items never cost a second call. There is no built-in keyword map: Gemini
// categorises every item the first time it is seen.

const STORAGE_KEY = 'smartlist_category_map';

const readCached = () => {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    return cached ? JSON.parse(cached) : {};
  } catch (e) {
    console.error('Failed to parse cached category map', e);
    return {};
  }
};

export const getCategoryMap = () => readCached();

export const saveToCategoryMap = (key, value) => {
  const map = readCached();
  map[key] = value;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (e) {
    console.error('Failed to save category map', e);
  }
};

const cacheKey = (name) => name.trim().toLowerCase();

export const saveCategory = (name, value) => saveToCategoryMap(cacheKey(name), value);

// Returns the cached { category, location } for exactly this item name, or null.
export const lookupCategory = (name) => getCategoryMap()[cacheKey(name)] || null;
