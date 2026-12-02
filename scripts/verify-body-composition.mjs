/** Regressões matemáticas com dados fictícios; sem rede nem escrita no banco. */
import assert from 'node:assert/strict';
import * as body from '../features/saude/service/bodyCompositionService.js';
import { normalizeAssessmentInput, validateAssessmentInput, buildComparison } from '../features/saude/service/avaliacoesService.js';
let checks = 0;
function eq(actual, expected, message) { assert.deepEqual(actual, expected, message); checks++; }
function ok(value, message) { assert.ok(value, message); checks++; }
const profileM = { sexo: 'male', data_nascimento: '1992-06-15', altura_cm: 178 };
const profileF = { sexo: 'female', data_nascimento: '1995-08-22', altura_cm: 165 };
const maleSites = { chestMm: 14, abdominalMm: 22, thighMm: 18 };
const femaleSites = { tricepsMm: 16, suprailiacMm: 14, thighMm: 20 };
const jp7Sites = { ...maleSites, midaxillaryMm: 12, tricepsMm: 10, subscapularMm: 13, suprailiacMm: 11 };
const row = { id: 'a', avaliado_em: '2026-11-01', peso_kg: 87.5, altura_cm: 178, pescoco_cm: 39, cintura_cm: 90, quadril_cm: 98, peito_mm: 14, abdominal_mm: 22, coxa_mm: 18, protocolo_cintura: 'who' };
const femaleRow = { id: 'f', avaliado_em: '2026-11-01', peso_kg: 62, altura_cm: 165, pescoco_cm: 32, cintura_cm: 74, quadril_cm: 98, triceps_mm: 16, suprailiaca_mm: 14, coxa_mm: 20, protocolo_cintura: 'who' };
const fullRow = { ...row, id: 'b', axilar_media_mm: 12, triceps_mm: 10, subescapular_mm: 13, suprailiaca_mm: 11 };

// Fórmulas conferidas com substituição direta dos coeficientes publicados.
eq(body.calcBmi(87.5, 178), 27.6, 'IMC');
eq(body.calcBmi(50, 165), 18.4, 'IMC baixo');
for (const bad of [0, -1, null, undefined, '', NaN, Infinity]) {
  eq(body.calcBmi(bad, 178), null, 'peso inválido no IMC');
  eq(body.calcBmi(80, bad), null, 'altura inválida no IMC');
}
for (const [bmi, category] of [[18.49,'underweight'],[18.5,'normal'],[24.99,'normal'],[25,'overweight'],[29.99,'overweight'],[30,'obese']]) eq(body.bmiCategory(bmi)?.key, category, 'limite IMC');
eq(body.bmiCategory(NaN), null);
eq(body.ageOnDate('1992-06-15', '2026-06-14'), 33);
eq(body.ageOnDate('1992-06-15', '2026-06-15'), 34);
eq(body.ageOnDate(null, '2026-11-01'), null);
for (const date of ['2026-02-30','2025-02-29','2026-13-01','not-a-date']) {
  eq(body.validDate(date), false, `data inválida ${date}`);
  eq(body.ageOnDate(date, '2026-11-01'), null);
}
eq(body.validDate('2024-02-29'), true);
eq(body.navyBodyFat({ sex:'male',heightCm:178,neckCm:39,waistCm:90 }), 19.4);
eq(body.navyBodyFat({ sex:'female',heightCm:165,neckCm:32,waistCm:74,hipCm:98 }), 28.4);
eq(body.navyBodyFat({ sex:'female',heightCm:165,neckCm:32,waistCm:74 }), null);
eq(body.navyBodyFat({ sex:'male',heightCm:178,neckCm:40,waistCm:40 }), null);
eq(body.navyBodyFat({ sex:'other',heightCm:178,neckCm:39,waistCm:90 }), null);
eq(body.jp3BodyFat({ sex:'male',age:34,...maleSites }), 16.7);
eq(body.jp3BodyFat({ sex:'female',age:31,...femaleSites }), 20.9);
eq(body.jp7BodyFat({ sex:'male',age:34,...jp7Sites }), 15.1);
eq(body.jp7BodyFat({ sex:'female',age:31,chestMm:12,midaxillaryMm:11,tricepsMm:16,subscapularMm:14,abdominalMm:18,suprailiacMm:14,thighMm:20 }), 21.5);
for (const [sex, sites] of [['male',maleSites], ['female',femaleSites]]) {
  for (const key of Object.keys(sites)) for (const value of [null,undefined,'',0,-1,NaN,Infinity]) eq(body.jp3BodyFat({sex,age:30,...sites,[key]:value}), null, `JP3 ${sex} ${key} deve rejeitar ${value}`);
  for (const key of Object.keys(jp7Sites)) for (const value of [null,undefined,'',0,-1,NaN,Infinity]) eq(body.jp7BodyFat({sex,age:30,...jp7Sites,[key]:value}), null, `JP7 ${sex} ${key} deve rejeitar ${value}`);
  const max = sex === 'male' ? 61 : 55;
  for (const age of [18,max]) ok(body.jp3BodyFat({sex,age,...sites}) != null, 'idade limite JP válida');
  for (const age of [17,max+1,null,NaN,Infinity]) {
    eq(body.jp3BodyFat({sex,age,...sites}), null, 'idade fora JP3');
    eq(body.jp7BodyFat({sex,age,...jp7Sites}), null, 'idade fora JP7');
  }
}
eq(body.jp3BodyFat({sex:'female',age:30,tricepsMm:80,suprailiacMm:80,thighMm:80}), null, 'polinômio JP3 além do vértice');
for (const sex of ['male','female']) eq(body.jp7BodyFat({sex,age:30,...Object.fromEntries(Object.keys(jp7Sites).map(k=>[k,70]))}), null, 'JP7 não inverte gordura em somas extremas');
eq(body.bodyMasses(87.5,18.5), {fat_mass_kg:16.2,lean_mass_kg:71.3,lean_mass_pct:81.5});
for (const pct of [null,undefined,'',NaN,Infinity,-1,101]) eq(body.bodyMasses(80,pct), {fat_mass_kg:null,lean_mass_kg:null,lean_mass_pct:null}, 'gordura ausente não vira zero');
eq(body.mifflinStJeor({sex:'male',weightKg:87.5,heightCm:178,age:34}),1823);
eq(body.mifflinStJeor({sex:'female',weightKg:62,heightCm:165,age:31}),1335);
for (const age of [18,79,null,undefined,NaN,Infinity]) eq(body.mifflinStJeor({sex:'male',weightKg:80,heightCm:180,age}),null);
for (const age of [19,78]) ok(body.mifflinStJeor({sex:'male',weightKg:80,heightCm:180,age}) > 0);
eq(body.mifflinStJeor({sex:'other',weightKg:80,heightCm:180,age:30}),null);
eq(body.cunninghamTmb(71.3),2069);
eq(body.cunninghamTmb(null),null);
eq(body.idealWeightRange(178),{min_kg:58.6,max_kg:78.9,reference:'IMC 18,5–24,9 (OMS)'});

// Gallagher: uma referência única, idade conhecida e sem diagnosticar atleta pelo percentual.
for (const [sex,bands] of [['male',[[8,20,25],[11,22,28],[13,25,30]]],['female',[[21,33,39],[23,34,40],[24,36,42]]]]) {
  for (const [index,age] of [20,40,60].entries()) {
    const [low,normal,over]=bands[index];
    for (const [pct,key] of [[low-0.1,'below'],[low,'normal'],[normal-0.1,'normal'],[normal,'overweight'],[over,'obese']]) eq(body.bodyFatCategory(sex,pct,age)?.key,key);
  }
  for (const age of [null,undefined,19,80,NaN]) eq(body.bodyFatCategory(sex,20,age),null);
  for (const pct of [null,undefined,'',0,NaN,Infinity]) eq(body.bodyFatCategory(sex,pct,30),null);
}
for (const [sex,waist,key] of [['male',90,'ok'],['male',96,'raised'],['male',110,'high'],['female',78,'ok'],['female',84,'raised'],['female',90,'high']]) eq(body.waistRisk(sex,waist)?.key,key);
for (const [sex,ratio,key] of [['male',0.9,'ok'],['male',0.9001,'raised'],['male',1.1,'raised'],['female',0.85,'ok'],['female',0.8501,'raised']]) eq(body.waistHipRisk(sex,ratio)?.key,key);
for (const r of [null,undefined,'',NaN,Infinity,0]) eq(body.waistHipRisk('male',r),null);

const base=body.enrichAssessment(row,profileM);
const full=body.enrichAssessment(fullRow,profileM);
eq(base.body_fat_method,'jp3'); eq(full.body_fat_method,'jp7');
eq(base.body_fat_category.key,'normal');
eq(base.waist_risk.key,'ok');
eq(base.waist_hip_risk.key,'raised');
const noFat=body.enrichAssessment({avaliado_em:'2026-11-01',peso_kg:80,altura_cm:180},profileM);
for (const key of ['body_fat_pct','fat_mass_kg','lean_mass_kg','lean_mass_pct','body_fat_category','waist_hip_risk','tmb_cunningham_kcal']) eq(noFat[key],null,`80kg sem gordura: ${key}`);
const navyOnly={...row,peito_mm:null,abdominal_mm:null,coxa_mm:null,protocolo_cintura:'navy'};
eq(body.resolveBodyFat(navyOnly,profileM).method,'navy');
eq(body.resolveBodyFat({...navyOnly,protocolo_cintura:'who'},profileM).method,null,'cintura OMS não alimenta Navy');
eq(body.resolveBodyFat({...navyOnly,protocolo_cintura:null},profileM).method,null,'legado não recebe protocolo implícito');
const navy=body.enrichAssessment(navyOnly,profileM);
eq(navy.waist_risk,null); eq(navy.waist_hip_risk,null);
const legacy=body.enrichAssessment({...row,protocolo_cintura:null},profileM);
eq(legacy.waist_risk,null); eq(legacy.waist_hip_risk,null); ok(legacy.assessment_warnings.some(s=>/Protocolo/.test(s)));
const belowAge=body.enrichAssessment(row,{...profileM,data_nascimento:'2010-01-01'});
for(const key of ['body_fat_pct','bmi_category','ideal_weight','waist_risk','waist_hip_risk','tmb_mifflin_kcal','tmb_cunningham_kcal']) eq(belowAge[key],null,'sem referência adulta para menor');
const rawRatio=body.enrichAssessment({...row,cintura_cm:90.1,quadril_cm:100},profileM);
eq(rawRatio.waist_hip_ratio,0.9); eq(rawRatio.waist_hip_risk.key,'raised','classificar RCQ antes de arredondar');
const rawBmi=body.enrichAssessment({...row,peso_kg:74.97,altura_cm:173.2},profileM);
eq(rawBmi.bmi,25); eq(rawBmi.bmi_category.key,'normal','classificar IMC antes de arredondar');

const different=body.compareAssessments(base,full);
eq(different.composition_comparable,false); ok(different.composition_warning);
for(const key of ['delta_body_fat_pct','delta_fat_mass_kg','delta_lean_mass_kg','fat_loss_kg','lean_gain_kg']) eq(different[key],null,'troca de método não inventa evolução');
eq(different.delta_peso_kg,0);
const newer=body.enrichAssessment({...row,id:'c',avaliado_em:'2026-11-15',peso_kg:85,cintura_cm:88,peito_mm:12,abdominal_mm:20,coxa_mm:16},profileM);
const same=body.compareAssessments(base,newer);
eq(same.composition_comparable,true); eq(same.composition_warning,null); eq(same.delta_peso_kg,-2.5); ok(same.delta_body_fat_pct<0); ok(same.fat_loss_kg>0); eq(same.delta_cintura_cm,-2); eq(same.delta_waist_hip_ratio,-0.02);
const tapeChanged=body.compareAssessments(base,{...newer,protocolo_cintura:'navy'});
eq(tapeChanged.delta_cintura_cm,null); eq(tapeChanged.delta_waist_hip_ratio,null); ok(tapeChanged.tape_warning);
const manual=body.enrichAssessment({...row,metodo_preferido:'manual',gordura_pct_informada:20},profileM);
eq(body.compareAssessments(manual,{...manual,gordura_pct_informada:18}).composition_comparable,false);
eq(body.compareAssessments(null,newer),null);
eq(body.compareAssessments(legacy,{...legacy}).delta_cintura_cm,null);
eq(buildComparison([row,fullRow],'a','a',profileM),null);

// Validação na entrada do cadastro.
eq(validateAssessmentInput(row,profileM).error,null);
eq(validateAssessmentInput(femaleRow,profileF).error,null);
eq(validateAssessmentInput({...row,peso_kg:'87,5',altura_cm:''},profileM).data.peso_kg,87.5);
eq(validateAssessmentInput({...row,peso_kg:'87,5',altura_cm:''},profileM).data.altura_cm,178);
for(const date of ['2026-02-30','2025-02-29','9999-01-01','01/11/2026']) ok(validateAssessmentInput({...row,avaliado_em:date},profileM).error,`rejeita data ${date}`);
ok(validateAssessmentInput(row,{...profileM,data_nascimento:'2010-01-01'}).error);
ok(validateAssessmentInput(row,{...profileM,data_nascimento:null}).error);
ok(validateAssessmentInput(row,{...profileM,sexo:'other'}).error);
ok(validateAssessmentInput({...row,protocolo_cintura:'random'},profileM).error);
for(const key of ['peso_kg','altura_cm','pescoco_cm','cintura_cm','quadril_cm','peito_mm','abdominal_mm','coxa_mm']) for (const value of [null,'',NaN,Infinity,-1]) ok(validateAssessmentInput({...row,[key]:value},key==='altura_cm'?{...profileM,altura_cm:null}:profileM).error,`rejeita ${key}=${value}`);
ok(validateAssessmentInput({...row,protocolo_cintura:'navy',cintura_cm:40,pescoco_cm:40},profileM).error);
const normalized=normalizeAssessmentInput({avaliado_em:'2026-11-01',peso_kg:'90',altura_cm:'180',axilar_media_mm:'11,5',observacoes:'  teste  '});
eq(normalized.axilar_media_mm,11.5); eq(normalized.observacoes,'teste'); eq(normalized.metodo_preferido,'auto'); eq(normalized.protocolo_cintura,null);
console.log(`Resultado: ${checks} verificações matemáticas e de entrada aprovadas.`);
