import { CHEVRON_FOLD } from '../../lib/icons.js';

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function num(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
}

function formatGrams(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g`;
}

/** Macros do banco são sempre por 100 g; a porção usual pode ser 100 g, 1 un ou livre. */
export function foodReferenceMeta(food = {}) {
  const portion = String(food.porcao || food.porcao_equivalente || '').trim();
  const weight = Number(food.peso_referencia_g);
  const hasWeight = Number.isFinite(weight) && weight > 0;
  const weightLabel = hasWeight ? formatGrams(weight) : '';
  const isUnit = /\b1\s*un(?:idade)?\b|\bun\b\s*\(|\bunidade\b/i.test(portion);
  const isFree = /livre|à vontade|a vontade|pequena quantidade|pitada|a gosto|conforme orientação/i.test(portion);

  let portionKind = '100 g';
  let portionNote = 'Porção usual igual à base nutricional';
  if (isUnit) {
    portionKind = '1 un';
    portionNote = weightLabel ? `1 unidade ≈ ${weightLabel}` : (portion || '1 unidade');
  } else if (isFree) {
    portionKind = 'Livre';
    portionNote = weightLabel
      ? `Uso livre · base nutricional ${weightLabel}`
      : 'Uso livre · base nutricional 100 g';
  } else if (hasWeight && Math.abs(weight - 100) > 0.05) {
    portionKind = weightLabel;
    portionNote = portion && portion !== weightLabel ? portion : `Porção usual ${weightLabel}`;
  } else if (portion) {
    portionKind = /100\s*g/i.test(portion) || !portion ? '100 g' : portion;
    portionNote = hasWeight ? `Porção usual ${weightLabel}` : portion;
  }

  return {
    macrosBasis: '100 g',
    portionKind,
    portionNote,
    weightLabel: weightLabel || '100 g',
    category: food.categoria || 'Sem categoria',
  };
}

function foodPortionLabel(food) {
  return foodReferenceMeta(food).portionNote;
}

function foodSearchHaystack(food) {
  return `${food.item || ''} ${food.categoria || ''} ${food.porcao || ''}`.toLowerCase();
}

export function filterFoodCatalog(foods = [], { query = '', categoria = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const cat = String(categoria || '').trim();
  return foods.filter((food) => {
    if (cat && food.categoria !== cat) return false;
    if (!q) return true;
    return foodSearchHaystack(food).includes(q);
  });
}

export function foodCategories(foods = []) {
  return [...new Set(foods.map((food) => food.categoria).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function renderMacroChip(label, value, unit, tone) {
  return `<span class="saude-food-macro saude-food-macro--${tone}"><small>${esc(label)}</small><strong>${num(value)}<span>${esc(unit)}</span></strong></span>`;
}

function renderBriefTags(food, meta) {
  return `
    <span class="saude-food-ref-badge" title="Macros sempre por 100 g">por ${esc(meta.macrosBasis)}</span>
    <span class="saude-food-ref-pill">porção <b>${esc(meta.portionKind)}</b></span>
    <span class="saude-food-tag saude-food-tag--kcal">${num(food.kcal_100g)} kcal</span>
    <span class="saude-food-tag saude-food-tag--protein">P ${num(food.proteina_100g)} g</span>
    <span class="saude-food-tag saude-food-tag--carb">C ${num(food.carboidrato_100g)} g</span>
    <span class="saude-food-tag saude-food-tag--fat">G ${num(food.gordura_100g)} g</span>`;
}

export function renderFoodCatalogRows(foods = [], { query = '', categoria = '' } = {}) {
  const filtered = filterFoodCatalog(foods, { query, categoria });
  const rows = filtered.slice(0, 300).map((food) => {
    const meta = foodReferenceMeta(food);
    return `
    <li class="saude-food-catalog-row">
      <details class="saude-food-catalog-details">
        <summary class="saude-food-catalog-summary">
          <div class="saude-food-catalog-summary__body">
            <strong>${esc(food.item)}</strong>
            <div class="saude-food-catalog-row__refs">${renderBriefTags(food, meta)}</div>
          </div>
          <span class="saude-food-catalog-summary__chevron" aria-hidden="true">${CHEVRON_FOLD}</span>
        </summary>
        <div class="saude-food-catalog-details__body">
          <div class="saude-food-catalog-row__top">
            <span class="saude-food-catalog-row__category">${esc(meta.category)}</span>
            <span class="saude-food-ref-pill saude-food-ref-pill--soft">${esc(meta.portionNote)}</span>
          </div>
          <div class="saude-food-catalog-row__macros" aria-label="Informação nutricional por 100 g">
            ${renderMacroChip('Energia', food.kcal_100g, 'kcal', 'kcal')}
            ${renderMacroChip('Proteína', food.proteina_100g, 'g', 'protein')}
            ${renderMacroChip('Carboidrato', food.carboidrato_100g, 'g', 'carb')}
            ${renderMacroChip('Gordura', food.gordura_100g, 'g', 'fat')}
          </div>
          <small class="saude-food-catalog-row__source">${esc(food.fonte_nutricional || 'Referência nutricional')}</small>
        </div>
      </details>
    </li>`;
  }).join('');
  return {
    count: filtered.length,
    html: rows || '<li class="saude-empty-row">Nenhum alimento encontrado com esse filtro.</li>',
  };
}

export function renderFoodCatalogPage({
  foods = [],
  query = '',
  categoria = '',
  showForm = false,
} = {}) {
  const categories = foodCategories(foods);
  const { count, html } = renderFoodCatalogRows(foods, { query, categoria });

  return `<section class="module-page saude-food-catalog-page">
    <button class="back-link" type="button" data-module="portfolio">‹ Voltar para dietas</button>
    <header class="module-heading">
      <div>
        <span class="eyebrow">MÓDULO DIETAS</span>
        <h1>🥗 Catálogo de alimentos</h1>
        <p>Busque por nome ou categoria. Macros <strong>por 100 g</strong>; a porção usual (100 g, 1 un ou livre) fica nas tags. Toque na seta para ver detalhes.</p>
      </div>
      <button type="button" class="button button--primary" data-food-catalog-action="${showForm ? 'hide-form' : 'show-form'}">${showForm ? 'Fechar cadastro' : '➕ Novo alimento'}</button>
    </header>
    <div class="saude-food-catalog-filters">
      <label>Buscar<input type="search" data-food-catalog-query value="${esc(query)}" placeholder="Ex.: frango, banana, iogurte" autocomplete="off" /></label>
      <label>Categoria
        <select data-food-catalog-category>
          <option value="">Todas</option>
          ${categories.map((name) => `<option value="${esc(name)}" ${name === categoria ? 'selected' : ''}>${esc(name)}</option>`).join('')}
        </select>
      </label>
    </div>
    <p class="fin-section-label" data-food-catalog-count>📋 ${count} alimento${count === 1 ? '' : 's'}${count > 300 ? ' · mostrando os 300 primeiros' : ''} · total no catálogo ${foods.length}</p>
    ${showForm ? renderFoodCreateForm(categories) : ''}
    <ul class="saude-food-catalog-list" data-food-catalog-list>${html}</ul>
  </section>`;
}

function renderFoodCreateForm(categories = []) {
  return `<form class="saude-food-create-form" data-food-create-form>
    <h2>Cadastrar alimento</h2>
    <p>Informe os macros <strong>por 100 g</strong>. Se a porção usual for 1 unidade, preencha também o peso típico da unidade.</p>
    <div class="saude-food-create-grid">
      <label>Nome<input name="item" required maxlength="200" placeholder="Ex.: Iogurte grego zero" /></label>
      <label>Categoria
        <input name="categoria" list="food-catalog-categories" required maxlength="80" placeholder="Ex.: Laticínios e ovos" />
        <datalist id="food-catalog-categories">${categories.map((name) => `<option value="${esc(name)}"></option>`).join('')}</datalist>
      </label>
      <label>Porção usual<input name="porcao" maxlength="200" placeholder="Ex.: 100 g ou 1 un (~50 g)" /></label>
      <label>Peso da porção (g)<input name="peso_referencia_g" type="number" min="0.01" max="10000" step="0.01" placeholder="100" /></label>
      <label>Kcal / 100 g<input name="kcal_100g" type="number" min="0" max="2000" step="0.1" required /></label>
      <label>Proteína / 100 g<input name="proteina_100g" type="number" min="0" max="1000" step="0.1" required /></label>
      <label>Carboidrato / 100 g<input name="carboidrato_100g" type="number" min="0" max="1000" step="0.1" required /></label>
      <label>Gordura / 100 g<input name="gordura_100g" type="number" min="0" max="1000" step="0.1" required /></label>
    </div>
    <label>Observações<textarea name="observacoes" rows="2" maxlength="500" placeholder="Opcional"></textarea></label>
    <button class="button button--primary" type="submit">Salvar no catálogo</button>
  </form>`;
}

export function renderFoodPickerList(foods = [], { query = '', selectedId = '' } = {}) {
  const filtered = filterFoodCatalog(foods, { query }).slice(0, 80);
  if (!filtered.length) {
    return '<p class="saude-empty-row">Nenhum alimento encontrado. Cadastre no catálogo ou refine a busca.</p>';
  }
  return `<ul class="saude-food-picker-list" role="listbox">${filtered.map((food) => {
    const meta = foodReferenceMeta(food);
    return `
    <li>
      <button type="button" class="saude-food-picker-option${String(food.id) === String(selectedId) ? ' is-selected' : ''}" data-food-pick="${esc(food.id)}" role="option" aria-selected="${String(food.id) === String(selectedId)}">
        <span>
          <strong>${esc(food.item)}</strong>
          <small>${esc(meta.category)} · porção ${esc(meta.portionKind)} · macros por 100 g</small>
        </span>
        <span class="saude-food-picker-option__macros">${num(food.kcal_100g)} kcal · P ${num(food.proteina_100g)} g · C ${num(food.carboidrato_100g)} g · G ${num(food.gordura_100g)} g</span>
      </button>
    </li>`;
  }).join('')}</ul>`;
}
