/** Fórmulas alinhadas ao MyFitnessClient / Hodgdon–Beckett (Navy) / Jackson–Pollock 3 + Siri. */

const numeric = (value) => value == null || (typeof value === 'string' && !value.trim()) || !['number', 'string'].includes(typeof value) ? NaN : Number(value);
const positive = (value) => Number.isFinite(numeric(value)) && numeric(value) > 0;
const validJpAge = (sex, age) => Number.isFinite(numeric(age)) && age >= 18 && age <= (sex === 'male' ? 61 : sex === 'female' ? 55 : 0);

export function validDate(value) {
  const iso = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso;
}

const round1 = (value) => Math.round(Number(value) * 10) / 10;
const round2 = (value) => Math.round(Number(value) * 100) / 100;

export function ageOnDate(birthDate, onDate = new Date()) {
  if (!validDate(birthDate) || (!(onDate instanceof Date) && !validDate(onDate))) return null;
  const birth = new Date(`${String(birthDate).slice(0, 10)}T12:00:00`);
  const ref = onDate instanceof Date ? onDate : new Date(`${String(onDate).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(ref.getTime())) return null;
  let age = ref.getFullYear() - birth.getFullYear();
  const m = ref.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < birth.getDate())) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

export function calcBmi(weightKg, heightCm) {
  const w = Number(weightKg);
  const h = Number(heightCm) / 100;
  if (!positive(w) || !positive(h)) return null;
  return round1(w / (h * h));
}

export function bmiCategory(bmi) {
  if (!positive(bmi)) return null;
  if (bmi < 18.5) return { key: 'underweight', label: 'Abaixo do peso' };
  if (bmi < 25) return { key: 'normal', label: 'Peso normal' };
  if (bmi < 30) return { key: 'overweight', label: 'Sobrepeso' };
  return { key: 'obese', label: 'Obesidade' };
}

function siriFromDensity(density) {
  if (!(density > 0)) return null;
  const pct = (4.95 / density - 4.5) * 100;
  if (!Number.isFinite(pct) || pct < 1 || pct > 70) return null;
  return round1(pct);
}

/** US Navy (Hodgdon & Beckett, 1984) — medidas em cm. */
export function navyBodyFat({ sex, heightCm, neckCm, waistCm, hipCm }) {
  const height = Number(heightCm);
  const neck = Number(neckCm);
  const waist = Number(waistCm);
  const hip = Number(hipCm);
  if (![height, neck, waist].every(positive)) return null;
  if (sex === 'male' && !(waist > neck)) return null;
  let density;
  if (sex === 'male') {
    density = 1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(height);
  } else if (sex === 'female') {
    if (!positive(hip) || !(waist + hip > neck)) return null;
    density = 1.29579 - 0.35004 * Math.log10(waist + hip - neck) + 0.221 * Math.log10(height);
  } else {
    return null;
  }
  return siriFromDensity(density);
}

/** Jackson–Pollock 3 sítios + Siri. Dobras em mm. */
export function jp3BodyFat({ sex, age, chestMm, abdominalMm, thighMm, tricepsMm, suprailiacMm }) {
  if (!validJpAge(sex, age)) return null;
  let sum;
  let density;
  if (sex === 'male') {
    if (![chestMm, abdominalMm, thighMm].every(positive)) return null;
    sum = Number(chestMm) + Number(abdominalMm) + Number(thighMm);
    if (!(sum > 0) || sum > (sex === 'male' ? 0.0008267 / 0.0000032 : 0.0009929 / 0.0000046)) return null;
    density = 1.10938 - 0.0008267 * sum + 0.0000016 * sum * sum - 0.0002574 * age;
  } else if (sex === 'female') {
    if (![tricepsMm, suprailiacMm, thighMm].every(positive)) return null;
    sum = Number(tricepsMm) + Number(suprailiacMm) + Number(thighMm);
    if (!(sum > 0) || sum > (sex === 'male' ? 0.0008267 / 0.0000032 : 0.0009929 / 0.0000046)) return null;
    density = 1.0994921 - 0.0009929 * sum + 0.0000023 * sum * sum - 0.0001392 * age;
  } else {
    return null;
  }
  return siriFromDensity(density);
}

/** Jackson–Pollock 7 sítios + Siri. Exige as 7 dobras em mm. */
export function jp7BodyFat({
  sex,
  age,
  chestMm,
  midaxillaryMm,
  tricepsMm,
  subscapularMm,
  abdominalMm,
  suprailiacMm,
  thighMm,
}) {
  if (!validJpAge(sex, age)) return null;
  const sites = [chestMm, midaxillaryMm, tricepsMm, subscapularMm, abdominalMm, suprailiacMm, thighMm]
    .map(numeric);
  if (!sites.every(positive)) return null;
  const sum = sites.reduce((acc, value) => acc + value, 0);
  // Beyond the quadratic vertex, more skinfold would incorrectly imply less fat.
  if (sum > (sex === 'male' ? 0.00043499 / 0.0000011 : 0.00046971 / 0.00000112)) return null;
  let density;
  if (sex === 'male') {
    density = 1.112 - 0.00043499 * sum + 0.00000055 * sum * sum - 0.00028826 * age;
  } else if (sex === 'female') {
    density = 1.097 - 0.00046971 * sum + 0.00000056 * sum * sum - 0.00012828 * age;
  } else {
    return null;
  }
  return siriFromDensity(density);
}

export function bodyMasses(weightKg, bodyFatPct) {
  const w = Number(weightKg);
  const pct = numeric(bodyFatPct);
  if (!positive(w) || !Number.isFinite(pct) || pct < 0 || pct > 100) {
    return { fat_mass_kg: null, lean_mass_kg: null, lean_mass_pct: null };
  }
  const fat = round1(w * pct / 100);
  const lean = round1(w * (1 - pct / 100));
  return {
    fat_mass_kg: fat,
    lean_mass_kg: lean,
    lean_mass_pct: round1(100 - pct),
  };
}

/** Risco cardiometabólico pela cintura (OMS / SBC aproximado). */
export function waistRisk(sex, waistCm) {
  const w = Number(waistCm);
  if (!positive(w) || !sex) return null;
  if (sex === 'male') {
    if (w > 102) return { key: 'high', label: 'Risco muito aumentado', detail: '> 102 cm' };
    if (w > 94) return { key: 'raised', label: 'Risco aumentado', detail: '> 94 cm' };
    return { key: 'ok', label: 'Dentro do esperado', detail: '≤ 94 cm' };
  }
  if (sex === 'female') {
    if (w > 88) return { key: 'high', label: 'Risco muito aumentado', detail: '> 88 cm' };
    if (w > 80) return { key: 'raised', label: 'Risco aumentado', detail: '> 80 cm' };
    return { key: 'ok', label: 'Dentro do esperado', detail: '≤ 80 cm' };
  }
  return null;
}

/** RCQ: ponto de corte OMS; sem criar uma segunda faixa não referenciada. */
export function waistHipRisk(sex, ratio) {
  const r = numeric(ratio);
  if (!positive(r) || !['male', 'female'].includes(sex)) return null;
  const limit = sex === 'male' ? 0.9 : 0.85;
  return r > limit
    ? { key: 'raised', label: 'Risco aumentado', detail: sex === 'male' ? '> 0,90' : '> 0,85' }
    : { key: 'ok', label: 'Abaixo do ponto de corte', detail: sex === 'male' ? '≤ 0,90' : '≤ 0,85' };
}

/** TMB Mifflin-St Jeor (kcal/dia) — padrão clínico amplo. */
export function mifflinStJeor({ sex, weightKg, heightCm, age }) {
  const w = Number(weightKg);
  const h = Number(heightCm);
  const a = Number(age);
  if (![w, h].every(positive) || !Number.isFinite(a) || a < 19 || a > 78 || !['male', 'female'].includes(sex)) return null;
  const base = 10 * w + 6.25 * h - 5 * a;
  const tmb = sex === 'male' ? base + 5 : base - 161;
  return Number.isFinite(tmb) ? Math.round(tmb) : null;
}

/** TMB Cunningham a partir da massa magra (kcal/dia). */
export function cunninghamTmb(leanMassKg) {
  const lean = Number(leanMassKg);
  if (!positive(lean)) return null;
  return Math.round(500 + 22 * lean);
}

/** Faixa de peso associada ao IMC 18,5–24,9 para a altura informada. */
export function idealWeightRange(heightCm) {
  const h = Number(heightCm) / 100;
  if (!positive(h)) return null;
  return {
    min_kg: round1(18.5 * h * h),
    max_kg: round1(24.9 * h * h),
    reference: 'IMC 18,5–24,9 (OMS)',
  };
}

/** Gallagher et al. 2000: referências por idade, 20–79 anos; não diagnosticam obesidade. */
export function bodyFatCategory(sex, bodyFatPct, age) {
  const pct = numeric(bodyFatPct);
  const years = numeric(age);
  if (!Number.isFinite(pct) || pct <= 0 || pct > 70 || !Number.isFinite(years) || years < 20 || years > 79) return null;
  const band = years < 40 ? 0 : years < 60 ? 1 : 2;
  const limits = sex === 'male' ? [[8,20,25],[11,22,28],[13,25,30]][band]
    : sex === 'female' ? [[21,33,39],[23,34,40],[24,36,42]][band] : null;
  if (!limits) return null;
  const reference = 'Gallagher et al. (2000), referência por sexo e idade';
  if (pct < limits[0]) return { key: 'below', label: 'Abaixo da faixa de referência', reference };
  if (pct < limits[1]) return { key: 'normal', label: 'Na faixa de referência', reference };
  if (pct < limits[2]) return { key: 'overweight', label: 'Acima da faixa de referência', reference };
  return { key: 'obese', label: 'Muito acima da faixa de referência', reference };
}

const METHOD_LABELS = {
  manual: 'Informado manualmente',
  jp7: 'Pinça · Jackson-Pollock 7',
  jp3: 'Pinça · Jackson-Pollock 3',
  navy: 'Fita · US Navy',
};

export function resolveBodyFat(assessment, profile = {}) {
  const sex = profile.sexo || profile.sex || assessment.sexo;
  const age = validDate(assessment.avaliado_em)
    ? ageOnDate(profile.data_nascimento || profile.birth_date, assessment.avaliado_em)
    : null;
  const preferred = assessment.metodo_preferido || 'auto';
  const candidates = [];

  const manual = Number(assessment.gordura_pct_informada);
  if (Number.isFinite(manual) && manual > 0 && manual <= 70) {
    candidates.push({ method: 'manual', body_fat_pct: round1(manual) });
  }

  const jp7 = jp7BodyFat({
    sex,
    age,
    chestMm: assessment.peito_mm,
    midaxillaryMm: assessment.axilar_media_mm,
    tricepsMm: assessment.triceps_mm,
    subscapularMm: assessment.subescapular_mm,
    abdominalMm: assessment.abdominal_mm,
    suprailiacMm: assessment.suprailiaca_mm,
    thighMm: assessment.coxa_mm,
  });
  if (jp7 != null) candidates.push({ method: 'jp7', body_fat_pct: jp7 });

  const jp3 = jp3BodyFat({
    sex,
    age,
    chestMm: assessment.peito_mm,
    abdominalMm: assessment.abdominal_mm,
    thighMm: assessment.coxa_mm,
    tricepsMm: assessment.triceps_mm,
    suprailiacMm: assessment.suprailiaca_mm,
  });
  if (jp3 != null) candidates.push({ method: 'jp3', body_fat_pct: jp3 });

  const navy = navyBodyFat({
    sex,
    heightCm: assessment.altura_cm,
    neckCm: assessment.pescoco_cm,
    waistCm: assessment.cintura_cm,
    hipCm: assessment.quadril_cm,
  });
  if (navy != null && age >= 18 && assessment.protocolo_cintura === 'navy') candidates.push({ method: 'navy', body_fat_pct: navy });

  let chosen = null;
  if (preferred !== 'auto') {
    chosen = candidates.find((item) => item.method === preferred) || null;
  }
  if (!chosen) {
    // Medidas preenchidas: JP7 (7 dobras) → JP3 → fita (Navy) → manual.
    const order = ['jp7', 'jp3', 'navy', 'manual'];
    for (const key of order) {
      chosen = candidates.find((item) => item.method === key);
      if (chosen) break;
    }
  }

  return {
    sex,
    age,
    available_methods: candidates.map((item) => item.method),
    method: chosen?.method || null,
    method_label: chosen ? METHOD_LABELS[chosen.method] : null,
    body_fat_pct: chosen?.body_fat_pct ?? null,
  };
}

export function enrichAssessment(assessment, profile = {}) {
  const bmi = calcBmi(assessment.peso_kg, assessment.altura_cm);
  const resolved = resolveBodyFat(assessment, profile);
  const masses = bodyMasses(assessment.peso_kg, resolved.body_fat_pct);
  const whr = Number(assessment.cintura_cm) > 0 && Number(assessment.quadril_cm) > 0
    ? round2(Number(assessment.cintura_cm) / Number(assessment.quadril_cm))
    : null;
  const adult = resolved.age != null && resolved.age >= 18;
  const whoWaist = adult && assessment.protocolo_cintura === 'who';
  const ideal = adult ? idealWeightRange(assessment.altura_cm) : null;
  const warnings = [];
  if (!adult) warnings.push('Referências adultas indisponíveis: confira nascimento e data da avaliação.');
  if (!validJpAge(resolved.sex, resolved.age)) warnings.push('Jackson–Pollock disponível de 18 a 61 anos para homens e de 18 a 55 para mulheres.');
  if (!assessment.protocolo_cintura) warnings.push('Protocolo de cintura não registrado: confirme o local medido para habilitar Navy ou risco metabólico.');
  if (assessment.protocolo_cintura === 'navy') warnings.push('Cintura Navy: risco metabólico e classificação da RCQ indisponíveis; exigem medição OMS.');
  if (!resolved.method) warnings.push('Sem percentual de gordura válido: massas e Cunningham indisponíveis.');
  if (!bodyFatCategory(resolved.sex, resolved.body_fat_pct, resolved.age) && resolved.body_fat_pct != null) warnings.push('Referência de percentual de gordura disponível de 20 a 79 anos.');
  const tmbMifflin = mifflinStJeor({
    sex: resolved.sex,
    weightKg: assessment.peso_kg,
    heightCm: assessment.altura_cm,
    age: resolved.age,
  });
  const tmbCunningham = adult ? cunninghamTmb(masses.lean_mass_kg) : null;
  if (tmbMifflin == null) warnings.push('Mifflin disponível para adultos de 19 a 78 anos com sexo, peso, altura e idade válidos.');

  return {
    ...assessment,
    bmi,
    bmi_category: adult && bmi != null ? bmiCategory(Number(assessment.peso_kg) / (Number(assessment.altura_cm) / 100) ** 2) : null,
    body_fat_pct: resolved.body_fat_pct,
    body_fat_method: resolved.method,
    body_fat_method_label: resolved.method_label,
    body_fat_available_methods: resolved.available_methods,
    body_fat_category: bodyFatCategory(resolved.sex, resolved.body_fat_pct, resolved.age),
    fat_mass_kg: masses.fat_mass_kg,
    lean_mass_kg: masses.lean_mass_kg,
    lean_mass_pct: masses.lean_mass_pct,
    waist_hip_ratio: whr,
    waist_risk: whoWaist ? waistRisk(resolved.sex, assessment.cintura_cm) : null,
    waist_hip_risk: whoWaist && whr != null ? waistHipRisk(resolved.sex, Number(assessment.cintura_cm) / Number(assessment.quadril_cm)) : null,
    ideal_weight: ideal,
    tmb_mifflin_kcal: tmbMifflin,
    tmb_cunningham_kcal: tmbCunningham,
    age_at_assessment: resolved.age,
    assessment_warnings: warnings,
  };
}

export function compareAssessments(older, newer) {
  if (!older || !newer) return null;
  const delta = (a, b) => (!Number.isFinite(numeric(a)) || !Number.isFinite(numeric(b)) ? null : round1(b - a));
  const comparable = ['jp3', 'jp7', 'navy'].includes(older.body_fat_method) && older.body_fat_method === newer.body_fat_method && positive(older.body_fat_pct) && positive(newer.body_fat_pct);
  const compositionWarning = comparable ? null : 'Composição não comparável: métodos diferentes, não identificados ou dados ausentes. Medições manuais exigem confirmação do método de origem.';
  const tapeComparable = ['who', 'navy'].includes(older.protocolo_cintura) && older.protocolo_cintura === newer.protocolo_cintura;
  const dWeight = delta(older.peso_kg, newer.peso_kg);
  const dFatPct = !comparable ? null : delta(older.body_fat_pct, newer.body_fat_pct);
  const dFatMass = !comparable ? null : delta(older.fat_mass_kg, newer.fat_mass_kg);
  const dLean = !comparable ? null : delta(older.lean_mass_kg, newer.lean_mass_kg);
  const dBmi = delta(older.bmi, newer.bmi);
  const dWaist = !tapeComparable ? null : delta(older.cintura_cm, newer.cintura_cm);
  const dWhr = tapeComparable && positive(older.waist_hip_ratio) && positive(newer.waist_hip_ratio) ? round2(newer.waist_hip_ratio - older.waist_hip_ratio) : null;
  const dTmb = (older.tmb_mifflin_kcal != null && newer.tmb_mifflin_kcal != null)
    ? newer.tmb_mifflin_kcal - older.tmb_mifflin_kcal
    : null;

  return {
    composition_comparable: comparable,
    composition_warning: compositionWarning,
    tape_warning: tapeComparable ? null : 'Cintura e RCQ não comparadas: confirme protocolos iguais nos dois registros.',
    from_id: older.id,
    to_id: newer.id,
    from_date: older.avaliado_em,
    to_date: newer.avaliado_em,
    delta_peso_kg: dWeight,
    delta_bmi: dBmi,
    delta_body_fat_pct: dFatPct,
    delta_fat_mass_kg: dFatMass,
    delta_lean_mass_kg: dLean,
    delta_cintura_cm: dWaist,
    delta_waist_hip_ratio: dWhr,
    delta_tmb_mifflin_kcal: dTmb,
    fat_loss_kg: dFatMass != null && dFatMass < 0 ? round1(Math.abs(dFatMass)) : null,
    lean_gain_kg: dLean != null && dLean > 0 ? dLean : null,
  };
}
