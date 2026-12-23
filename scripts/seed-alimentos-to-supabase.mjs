/**
 * Sincroniza o catálogo com health_alimentos sem quebrar nomes existentes.
 * - atualiza por nome (case-insensitive)
 * - insere os que ainda não existem
 * Uso: node scripts/seed-alimentos-to-supabase.mjs
 */
import '../lib/env.js';
import { getSupabaseAdmin } from '../lib/supabase.js';
import { ALIMENTOS_NUTRICIONAIS } from '../features/saude/data/alimentosNutricionais.js';
import { assertUniqueFoodNames, foodNameKey } from '../lib/foodNameKey.js';

assertUniqueFoodNames(ALIMENTOS_NUTRICIONAIS, 'arquivo local');

const admin = getSupabaseAdmin();
const { data: existing, error: readError } = await admin
  .from('health_alimentos')
  .select('id, item, source_order');
if (readError) {
  console.error(readError);
  process.exit(1);
}

const byName = new Map();
for (const row of existing || []) {
  const key = foodNameKey(row.item);
  if (!key) continue;
  if (byName.has(key)) {
    // Mantém o menor id e remove o duplicado órfão.
    const keep = byName.get(key);
    const dropId = Number(row.id) < Number(keep.id) ? keep.id : row.id;
    if (Number(row.id) < Number(keep.id)) byName.set(key, row);
    const { error: delError } = await admin.from('health_alimentos').delete().eq('id', dropId);
    if (delError) {
      console.error('dedupe delete', dropId, delError);
      process.exit(1);
    }
    console.log(`removed duplicate id=${dropId} key=${key}`);
    continue;
  }
  byName.set(key, row);
}
let maxOrder = Math.max(0, ...(existing || []).map((row) => Number(row.source_order) || 0));
let updated = 0;
let inserted = 0;

for (const food of ALIMENTOS_NUTRICIONAIS) {
  const key = foodNameKey(food.item);
  const payload = {
    categoria: food.categoria,
    item: food.item,
    porcao_equivalente: food.porcao || '',
    peso_referencia_g: food.peso_referencia_g,
    kcal_100g: food.kcal_100g,
    proteina_100g: food.proteina_100g,
    carboidrato_100g: food.carboidrato_100g,
    gordura_100g: food.gordura_100g,
    observacoes: food.observacoes,
    fonte_nutricional: food.fonte_nutricional || 'TBCA/TACO; USDA FoodData Central (complementar)',
    updated_at: new Date().toISOString(),
  };
  const current = byName.get(key);
  if (current) {
    const { error } = await admin.from('health_alimentos').update(payload).eq('id', current.id);
    if (error) {
      console.error('update', food.item, error);
      process.exit(1);
    }
    updated += 1;
  } else {
    maxOrder += 1;
    const { data, error } = await admin
      .from('health_alimentos')
      .insert({ ...payload, source_order: maxOrder })
      .select('id, item, source_order')
      .single();
    if (error) {
      console.error('insert', food.item, error);
      process.exit(1);
    }
    byName.set(key, data);
    inserted += 1;
  }
}

const { count, error: countError } = await admin
  .from('health_alimentos')
  .select('id', { count: 'exact', head: true });
if (countError) {
  console.error(countError);
  process.exit(1);
}
console.log(`ok updated=${updated} inserted=${inserted} total=${count}`);
