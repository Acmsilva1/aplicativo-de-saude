/** Chave única de alimento: minúsculas, sem acento, espaços colapsados. */
export function foodNameKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function assertUniqueFoodNames(foods = [], label = 'catálogo') {
  const seen = new Map();
  const duplicates = [];
  for (const food of foods) {
    const key = foodNameKey(food?.item || food?.nome || '');
    if (!key) continue;
    if (seen.has(key)) {
      duplicates.push({ key, first: seen.get(key), duplicate: food.item || food.nome });
    } else {
      seen.set(key, food.item || food.nome);
    }
  }
  if (duplicates.length) {
    const sample = duplicates.slice(0, 8).map((row) => `${row.first} / ${row.duplicate}`).join('; ');
    throw new Error(`${label} tem ${duplicates.length} nome(s) duplicado(s): ${sample}`);
  }
  return seen.size;
}
