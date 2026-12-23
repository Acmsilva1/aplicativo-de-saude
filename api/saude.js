import { getUser, isMockAuthEnabled } from '../features/auth/service/authService.js';
import { saudeStore as store } from '../features/saude/data/saudeStore.js';
import { validWaterAmount, validWaterGoal, validWaterRequestId } from '../features/saude/service/waterIntakeService.js';
import { hasSupabaseConfig } from '../lib/env.js';
import { isTrialBlocked, TRIAL_EXPIRED_CODE, TRIAL_EXPIRED_MESSAGE } from '../lib/trial.js';
import {
  PROFESSOR_SELF_RESOURCES,
  assertProfessorOwnsStudent,
  resolveHealthTargetUserId,
} from '../lib/accessScope.js';

export default async function handler(req, res) {
  try {
    if (!isMockAuthEnabled() && !hasSupabaseConfig()) {
      return res.status(503).json({ error: 'Supabase não configurado neste ambiente.' });
    }

    const user = await getUser(req, res);
    if (!user) return res.status(401).json({ error: 'Entre para acessar.' });
    if (isTrialBlocked(user)) {
      return res.status(403).json({ error: TRIAL_EXPIRED_MESSAGE, code: TRIAL_EXPIRED_CODE });
    }

    const resource = String(req.query.resource || '');
    const requestedId = String(req.body?.user_id || req.query.user_id || '');
    const requireTarget = !(user.role === 'professor' && PROFESSOR_SELF_RESOURCES.has(resource));
    const scope = resolveHealthTargetUserId(user, requestedId, { requireTarget });
    if (!scope.ok) {
      return res.status(scope.status).json({ error: scope.error, ...(scope.code ? { code: scope.code } : {}) });
    }
    const professor = scope.professor;
    const id = scope.userId;

    if (!professor && !(await store.canUserAccess(user.id))) {
      return res.status(403).json({ error: 'Seu acesso está pausado pelo administrador.' });
    }

    if (professor && requireTarget) {
      if (!(await assertProfessorOwnsStudent(store, user.id, id))) {
        return res.status(404).json({ error: 'Aluno não encontrado ou não vinculado ao seu perfil de professor.' });
      }
    }

    if (resource === 'professor-users' && professor && req.method === 'GET') {
      return res.json({ users: await store.getProfessorUsers(user.id) });
    }
    if (resource === 'professor-dieta' && professor && req.method === 'GET' && req.query.summary === 'true') {
      const diets = await store.getProfessorDietSummaries(user.id, id);
      return diets
        ? res.json({ diets })
        : res.status(404).json({ error: 'Aluno não encontrado ou não vinculado ao seu perfil de professor.' });
    }
    if (resource === 'professor-agua' && professor && req.method === 'GET') {
      const result = await store.getProfessorWater(user.id, id);
      return result
        ? res.json(result)
        : res.status(404).json({ error: 'Aluno não encontrado ou não vinculado ao seu perfil de professor.' });
    }
    if (resource === 'professor-alimentos' && professor) {
      if (req.method === 'GET') return res.json({ foods: await store.listAlimentos() });
      if (req.method === 'POST') {
        const result = await store.createAlimento(req.body || {});
        return result.food
          ? res.status(201).json(result)
          : res.status(400).json({ error: result.error || 'Não foi possível cadastrar o alimento.' });
      }
    }
    if (resource === 'professor-portfolio' && professor) {
      if (req.method === 'GET') return res.json({ templates: await store.getTemplates(user.id) });
      const templateId = String(req.body?.id || '');
      if (req.method === 'DELETE') {
        return (await store.deleteTemplate(user.id, templateId))
          ? res.json({ ok: true })
          : res.status(404).json({ error: 'Modelo não encontrado.' });
      }
      if (['POST', 'PATCH'].includes(req.method)) {
        if (!String(req.body?.titulo || '').trim()) {
          return res.status(400).json({ error: 'Informe o nome do modelo.' });
        }
        if (req.method === 'PATCH' && !templateId) {
          return res.status(400).json({ error: 'Selecione o modelo.' });
        }
        const template = await store.saveTemplate(user.id, req.body, req.method === 'PATCH' ? templateId : null);
        return template
          ? res.status(req.method === 'POST' ? 201 : 200).json({ template })
          : res.status(404).json({ error: 'Modelo não encontrado.' });
      }
    }

    if (resource === 'dietas' && req.method === 'GET') {
      const diets = await store.getDiets(id);
      return req.query.nutrition === 'true'
        ? res.json({ diets, foods: await store.listAlimentos() })
        : res.json({ diets });
    }
    if (resource === 'professor-dieta' && professor) {
      if (req.method === 'GET') return res.json({ diets: await store.getProfessorDiets(id) });
      const dietId = String(req.body?.id || req.query.id || '');
      if (req.method === 'PATCH' && req.body.action === 'visibility') {
        if (!dietId || typeof req.body.visible_to_student !== 'boolean') {
          return res.status(400).json({ error: 'Informe a dieta e o status de publicação.' });
        }
        const result = await store.setDietVisibility(id, dietId, req.body.visible_to_student);
        return result
          ? res.json(result)
          : res.status(404).json({ error: 'Dieta não encontrada para este aluno.' });
      }
      if (req.method === 'DELETE') {
        return (await store.deleteDiet(id, dietId))
          ? res.json({ ok: true })
          : res.status(404).json({ error: 'Dieta não encontrada.' });
      }
      if (['POST', 'PATCH'].includes(req.method)) {
        if (!String(req.body.titulo || req.body.title || '').trim()) {
          return res.status(400).json({ error: 'Informe o nome da dieta.' });
        }
        if (req.method === 'PATCH' && !dietId) {
          return res.status(400).json({ error: 'Selecione a dieta.' });
        }
        const result = await store.saveDiet(id, req.body, req.method === 'PATCH' ? dietId : null);
        return result
          ? res.status(req.method === 'POST' ? 201 : 200).json(result)
          : res.status(404).json({ error: 'Dieta não encontrada.' });
      }
    }
    if (resource === 'professor-agua-meta' && professor) {
      if (req.method === 'DELETE' || (req.method === 'PATCH' && req.body.action === 'delete')) {
        return res.json(await store.deleteWaterGoal(id));
      }
      if (['POST', 'PATCH'].includes(req.method)) {
        const goal = Number(req.body.goal_ml);
        if (!validWaterGoal(goal)) {
          return res.status(400).json({ error: 'Meta deve ficar entre 100 e 10.000 ml.' });
        }
        return res.json(await store.setWaterGoal(id, goal, req.body.nome));
      }
    }
    if (resource === 'professor-avaliacoes' && professor && req.method === 'GET') {
      const result = await store.getProfessorAssessments(user.id, id);
      return result
        ? res.json(result)
        : res.status(404).json({ error: 'Aluno não encontrado ou não vinculado ao seu perfil de professor.' });
    }
    if (resource === 'professor-avaliacao' && professor) {
      const assessmentId = String(req.body?.id || req.query.id || '');
      if (req.method === 'DELETE') {
        return (await store.deleteAssessment(id, assessmentId))
          ? res.json({ ok: true })
          : res.status(404).json({ error: 'Avaliação não encontrada.' });
      }
      if (['POST', 'PATCH'].includes(req.method)) {
        if (req.method === 'PATCH' && !assessmentId) {
          return res.status(400).json({ error: 'Selecione a avaliação.' });
        }
        const result = await store.saveAssessment(id, req.body, req.method === 'PATCH' ? assessmentId : null);
        if (result?.error) return res.status(400).json({ error: result.error });
        return res.status(req.method === 'POST' ? 201 : 200).json(result);
      }
    }
    if (resource === 'avaliacoes' && !professor && req.method === 'GET') {
      return res.json({ assessments: await store.getAssessments(id) });
    }
    if (resource === 'agua' && !professor && req.method === 'GET') {
      return res.json(await store.getWater(id));
    }
    if (resource === 'agua-checkin' && !professor && req.method === 'POST') {
      const goalMl = await store.peekWaterGoal(id);
      if (!goalMl) {
        return res.status(400).json({ error: 'Peça ao professor para criar sua meta de água.' });
      }
      if (!validWaterAmount(req.body.amount_ml)) {
        return res.status(400).json({ error: 'Volume inválido.' });
      }
      const requestId = req.body.request_id;
      // Coluna request_id é uuid; aceita só UUID (compatível com validWaterRequestId).
      if (requestId != null && requestId !== '') {
        const asText = String(requestId);
        if (!validWaterRequestId(asText)
          || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(asText)) {
          return res.status(400).json({ error: 'Identificador de check-in inválido.' });
        }
      }
      return res.status(201).json(await store.addWater(id, Number(req.body.amount_ml), requestId));
    }
    return res.status(403).json({ error: 'Ação não permitida para seu perfil.' });
  } catch (error) {
    console.error('[saude]', error);
    return res.status(500).json({ error: 'Falha interna do módulo de saúde.' });
  }
}
