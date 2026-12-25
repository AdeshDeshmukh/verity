function sortedObject(_key: string, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const entries = Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return Object.fromEntries(entries);
}

// Object field order is immaterial to evidence. Array order and JSON types matter.
export function canonicalJson(value: unknown) {
  return JSON.stringify(value, sortedObject);
}
