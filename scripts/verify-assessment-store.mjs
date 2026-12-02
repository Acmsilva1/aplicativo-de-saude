/** Persistence contract tests with an in-memory PostgREST double. No Supabase/network. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const moduleUrl = new URL('../features/saude/data/supabaseSaudeStore.js', import.meta.url);
const rows = {
  health_user_profiles: [
    { user_id: 'student-a', nome: 'Aluno A', sexo: 'male', data_nascimento: '1990-01-01', altura_cm: 180, email: 'private@example.test' },
    { user_id: 'student-b', nome: 'Aluno B', sexo: 'female', data_nascimento: '1990-01-01', altura_cm: 165 },
  ],
  health_user_roles: [{ user_id: 'student-a', role: 'student', professor_id: 'professor-a', access_enabled: true }],
  health_body_assessments: [],
  health_diet_plans: [],
  health_water_goals: [],
  health_water_entries: [],
};
let errorOnce = null;
let deferredRpc = null;
let studentStatsError = null;
let sequence = 0;
const selectedColumns = [];
const rpcCalls = [];

async function rpc(name, args) {
  rpcCalls.push([name, args]);
  if (deferredRpc) return new Promise((resolve) => deferredRpc.set(name, resolve));
  if (errorOnce) { const error = errorOnce; errorOnce = null; return { data: null, error }; }
  if (name === 'health_professor_student_stats' && studentStatsError) return { data: null, error: studentStatsError };
  if (name === 'health_professor_student_stats') return { data: [], error: null };
  if (name !== 'health_professor_assessment_stats') throw new Error(`Unexpected RPC: ${name}`);
  const assessments = rows.health_body_assessments.filter((row) => row.user_id === 'student-a');
  return { data: [
    { user_id: 'student-a', assessment_count: String(assessments.length), latest_assessment: assessments.at(-1) || null },
    // Even an unexpected foreign summary is never added to the authorized list.
    { user_id: 'student-b', assessment_count: '99', latest_assessment: { user_id: 'student-b' } },
  ], error: null };
}

function query(table) {
  const filters = [];
  let action = 'select';
  let payload;
  let columns = '*';
  let single = false;
  const q = {
    select(value) { columns = value; selectedColumns.push([table, value]); return q; },
    eq(key, value) { filters.push((row) => row[key] === value); return q; },
    in(key, values) { filters.push((row) => values.includes(row[key])); return q; },
    gte(key, value) { filters.push((row) => row[key] >= value); return q; },
    lt(key, value) { filters.push((row) => row[key] < value); return q; },
    order() { return q; },
    maybeSingle() { single = true; return q; },
    insert(value) { action = 'insert'; payload = value; return q; },
    update(value) { action = 'update'; payload = value; return q; },
    delete() { action = 'delete'; return q; },
    then(resolve, reject) {
      try {
        if (errorOnce) { const error = errorOnce; errorOnce = null; return Promise.resolve({ error }).then(resolve, reject); }
        let result = rows[table].filter((row) => filters.every((f) => f(row)));
        if (action === 'insert') {
          result = [{ id: `assessment-${++sequence}`, created_at: '2026-11-01T12:00:00Z', ...payload }];
          rows[table].push(...result);
        }
        if (action === 'update') result.forEach((row) => Object.assign(row, payload));
        if (action === 'delete') rows[table] = rows[table].filter((row) => !result.includes(row));
        const count = result.length;
        result = result.map((row) => columns === '*' ? { ...row } : Object.fromEntries(columns.split(',').map((key) => [key.trim(), row[key.trim()]])));
        return Promise.resolve({ data: single ? result[0] || null : result, error: null, count }).then(resolve, reject);
      } catch (error) { return Promise.reject(error).then(resolve, reject); }
    },
  };
  return q;
}

const testKey = '__ritmoAssessmentStoreTest';
globalThis[testKey] = {
  getSupabaseAdmin: () => ({ from: query, rpc }),
  listAvailableStudents: async (professorId) => professorId === 'professor-a' ? [
    { id: 'student-a', name: 'Aluno A', sexo: 'male', data_nascimento: '1990-01-01' },
    { id: 'student-c', name: 'Aluno sem avaliação', sexo: 'female', data_nascimento: '1990-01-01' },
  ] : [],
};
const oldFetch = globalThis.fetch;
globalThis.fetch = () => { throw new Error('Network forbidden in persistence contract tests'); };
try {
  let source = await readFile(moduleUrl, 'utf8');
  source = source.replace(/import \{ getSupabaseAdmin \} from '[^']+';/, `const {getSupabaseAdmin} = globalThis.${testKey};`);
  source = source.replace(/import \{ listAvailableStudents \} from '[^']+';/, `const {listAvailableStudents} = globalThis.${testKey};`);
  source = source.replace(/from '(\.\.?\/[^']+)'/g, (_match, specifier) => `from '${new URL(specifier, moduleUrl).href}'`);
  const { supabaseSaudeStore: store } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const input = {
    avaliado_em: '2026-11-01', peso_kg: '80,5', altura_cm: 180,
    pescoco_cm: 39, cintura_cm: 90, quadril_cm: 98,
    peito_mm: 14, abdominal_mm: 22, coxa_mm: 18, protocolo_cintura: 'who',
    user_id: 'student-b', id: 'injected', body_fat_pct: 99,
  };
  const saved = await store.saveAssessment('student-a', input);
  assert.equal(saved.error, undefined);
  assert.equal(saved.assessment.user_id, 'student-a');
  assert.notEqual(saved.assessment.id, 'injected');
  assert.equal(saved.assessment.peso_kg, 80.5);
  assert.notEqual(saved.assessment.body_fat_pct, 99);
  assert.equal(saved.assessment.protocolo_cintura, 'who');
  const id = saved.assessment.id;
  assert.equal((await store.getAssessments('student-a')).length, 1);
  assert.equal((await store.getAssessments('student-b')).length, 0);
  assert.equal(await store.getAssessment('student-b', id), null);
  assert.equal((await store.getAssessment('student-a', id)).id, id);
  assert.equal(await store.getProfessorAssessments('professor-b', 'student-a'), null);
  const professorResult = await store.getProfessorAssessments('professor-a', 'student-a');
  assert.equal(professorResult.assessments.length, 1);
  assert.equal(professorResult.user.name, 'Aluno A');
  assert.equal(Object.hasOwn(professorResult.user, 'email'), false);
  assert.ok((await store.saveAssessment('student-b', input, id)).error);
  assert.equal((await store.getAssessment('student-a', id)).peso_kg, 80.5);
  assert.equal((await store.saveAssessment('student-a', { ...input, peso_kg: 79 }, id)).assessment.peso_kg, 79);
  assert.ok((await store.saveAssessment('student-a', { ...input, peso_kg: 0 })).error);
  assert.equal(rows.health_body_assessments.length, 1);
  const summaries = await store.getProfessorUsers('professor-a');
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].assessment_count, 1);
  assert.equal(summaries[0].latest_assessment.id, id);
  assert.equal(summaries[0].latest_assessment.bmi, 24.4);
  assert.equal(summaries[0].latest_assessment.body_fat_pct, (await store.getAssessment('student-a', id)).body_fat_pct);
  assert.equal(Object.hasOwn(summaries[0].latest_assessment, 'observacoes'), false);
  assert.equal(summaries[1].assessment_count, 0);
  assert.equal(summaries[1].latest_assessment, null);
  assert.equal(summaries.some((student) => student.id === 'student-b'), false);
  assert.deepEqual(rpcCalls[0], ['health_professor_assessment_stats', { p_professor_id: 'professor-a' }]);
  const rpcCount = rpcCalls.length;
  assert.deepEqual(await store.getProfessorUsers('unrelated-professor'), []);
  assert.equal(rpcCalls.length, rpcCount);
  // Both independent RPCs must start before either response is available.
  deferredRpc = new Map();
  let parallelFinished = false;
  const parallelSummary = store.getProfessorUsers('professor-a').then((value) => {
    parallelFinished = true;
    return value;
  });
  await new Promise((resolve) => setImmediate(resolve));
  const pending = deferredRpc;
  try {
    assert.deepEqual([...pending.keys()], ['health_professor_assessment_stats', 'health_professor_student_stats']);
    assert.equal(parallelFinished, false);
    pending.get('health_professor_student_stats')({ data: [], error: null });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(parallelFinished, false);
  } finally {
    deferredRpc = null;
    for (const resolve of pending.values()) resolve({ data: [], error: null });
  }
  assert.equal((await parallelSummary).length, 2);
  studentStatsError = { code: 'PGRST202', message: 'Could not find the function' };
  const fallbackSummary = await store.getProfessorUsers('professor-a');
  assert.equal(fallbackSummary[0].assessment_count, 1);
  assert.equal(fallbackSummary[0].diet_count, 0);
  assert.equal(fallbackSummary[0].water.total_ml, 0);
  const statsFailure = new Error('student stats database failure');
  studentStatsError = statsFailure;
  await assert.rejects(store.getProfessorUsers('professor-a'), (error) => error === statsFailure);
  studentStatsError = null;
  assert.equal(await store.deleteAssessment('student-b', id), false);
  assert.equal(await store.deleteAssessment('student-a', id), true);
  assert.equal((await store.getAssessments('student-a')).length, 0);
  assert.ok((await store.saveAssessment('unknown', input)).error);
  const simulatedError = new Error('simulated database failure');
  errorOnce = simulatedError;
  await assert.rejects(store.getAssessment('student-a', 'missing'), (error) => error === simulatedError);
  errorOnce = simulatedError;
  await assert.rejects(store.getProfessorUsers('professor-a'), (error) => error === simulatedError);
  assert.ok(selectedColumns.filter(([table]) => table === 'health_user_profiles').every(([, columns]) => !/email|telefone|password|token/.test(columns)));
  console.log('Persistence: 46 contract assertions passed (in-memory DB, network disabled).');
} finally {
  delete globalThis[testKey];
  globalThis.fetch = oldFetch;
}
