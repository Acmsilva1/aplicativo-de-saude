/** Renderizações sintéticas sem browser; PDF verifica HTML, não impressão/layout. */
import assert from 'node:assert/strict';
import { renderAssessmentEditor, renderAssessmentDetail, renderAssessmentCompare } from '../features/saude/avaliacoesView.js';
import { openAssessmentPdfReport } from '../features/saude/service/assessmentReport.js';
import { enrichAssessment } from '../features/saude/service/bodyCompositionService.js';
let checks=0;
const check=(condition,message)=>{assert.ok(condition,message);checks++;};
const profile={sexo:'male',data_nascimento:'1992-06-15',altura_cm:178,name:'Aluno fictício'};
const row={id:'a',avaliado_em:'2026-10-01',peso_kg:80,altura_cm:178,pescoco_cm:39,cintura_cm:90,quadril_cm:98,peito_mm:14,abdominal_mm:22,coxa_mm:18,protocolo_cintura:'who'};
const a=enrichAssessment(row,profile);
const b=enrichAssessment({...row,id:'b',avaliado_em:'2026-11-01',protocolo_cintura:'navy',axilar_media_mm:12,triceps_mm:10,subescapular_mm:13,suprailiaca_mm:11},profile);
const all=[a,b];
const fresh=renderAssessmentEditor({profile});
check(/value="who" selected/.test(fresh),'nova avaliação seleciona protocolo OMS');
check(/name="protocolo_cintura"[^>]*required/.test(fresh),'protocolo obrigatório');
check(fresh.includes('umbigo')&&fresh.includes('costela'),'orientações anatômicas OMS/Navy');
const legacy=renderAssessmentEditor({profile,editing:true,assessment:{...row,protocolo_cintura:null,gordura_pct_informada:18.5}});
check(/value="" selected/.test(legacy),'legado exige confirmação do protocolo');
check(/name="gordura_pct_informada" value="18.5"/.test(legacy),'edição preserva gordura manual legada');
check(!/value="who" selected/.test(legacy),'não inferir OMS para registro antigo');
for(const editable of [false,true]) {
  const html=renderAssessmentDetail(b,{editable,profile,assessments:all});
  check(html.includes('Composição não comparável'),'aviso método diferente no detalhe');
  check(html.includes('Cintura e RCQ não comparadas'),'aviso protocolo diferente no detalhe');
  check(!html.includes('Perda de gordura:'),'não exibir perda falsa');
  check(!html.includes('Ganho de massa magra:'),'não exibir ganho falso');
  check(!html.includes('undefined'),'não espalhar string no delta ausente');
  check(html.includes('Jackson-Pollock 7'),'método visível ao aluno e professor');
  check(html.includes('água, órgãos e ossos'),'explicar massa magra');
}
const compare=renderAssessmentCompare({assessments:all,fromId:'a',toId:'b',profile});
check(compare.includes('Composição não comparável'),'aviso na comparação');
check(compare.includes('Cintura e RCQ não comparadas'),'aviso de fita na comparação');
check(!compare.includes('Perda de gordura:'),'comparação não exibe perda falsa');
check(!compare.includes('Ganho de massa magra:'),'comparação não exibe ganho falso');
check(!compare.includes('undefined'),'comparação sem undefined');
const payload='<img src=x onerror=alert(1)>';
const warned={...b,assessment_warnings:[payload]};
for(const editable of [false,true]) {
  const html=renderAssessmentDetail(warned,{editable,profile,assessments:all});
  check(!html.includes(payload),'warning escapado');
  check(html.includes('&lt;img'),'warning permanece legível');
}
let report='';
const oldDocument=globalThis.document;
const oldTimeout=globalThis.setTimeout;
const doc={open(){},write(html){report=html;},close(){},readyState:'loading'};
const frame={style:{},setAttribute(){},remove(){},addEventListener(){},contentDocument:doc,contentWindow:{document:doc}};
globalThis.document={getElementById(){return null;},createElement(){return frame;},body:{appendChild(){}}};
globalThis.setTimeout=()=>0;
try {
  check(openAssessmentPdfReport({assessment:warned,profile,assessments:all}),'gerar HTML do relatório');
  check(report.includes('Composição não comparável'),'PDF avisa métodos diferentes');
  check(report.includes('Cintura e RCQ não comparadas'),'PDF avisa protocolos diferentes');
  check(!report.includes('Perda de gordura:'),'PDF não exibe perda falsa');
  check(!report.includes('Ganho de massa magra:'),'PDF não exibe ganho falso');
  check(report.includes('&lt;img')&&!report.includes(payload),'PDF escapa warning');
  check(report.includes('gasto total diário'),'PDF explica limite do gasto basal');
} finally {
  if(oldDocument===undefined) delete globalThis.document; else globalThis.document=oldDocument;
  globalThis.setTimeout=oldTimeout;
}
console.log(`Resultado: ${checks} verificações de interface e HTML do relatório aprovadas (sem browser/print real).`);
