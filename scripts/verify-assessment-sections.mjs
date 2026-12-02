/** Assessment section markup + controlled DOM doubles. Browser focus/FormData tested separately. */
import assert from 'node:assert/strict';
import { renderAssessmentEditor } from '../features/saude/avaliacoesView.js';
import { bindAssessmentSections, destroyAssessmentSections } from '../features/saude/service/assessmentSections.js';
let checks=0;
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const profile={name:'Pessoa fictícia',sexo:'male',altura_cm:178};
const assessment={id:'fake',avaliado_em:'2026-11-30',peso_kg:80.5,altura_cm:178,pescoco_cm:39,cintura_cm:90,quadril_cm:98,peito_mm:14,axilar_media_mm:12,triceps_mm:10,subescapular_mm:13,abdominal_mm:22,suprailiaca_mm:11,coxa_mm:18,gordura_pct_informada:18.5,observacoes:'Texto preservado',protocolo_cintura:'navy'};
const expectedNames=['avaliado_em','peso_kg','altura_cm','protocolo_cintura','pescoco_cm','cintura_cm','quadril_cm','peito_mm','axilar_media_mm','triceps_mm','subescapular_mm','abdominal_mm','suprailiaca_mm','coxa_mm','metodo_preferido','gordura_pct_informada','observacoes'].sort();
for(const sex of ['male','female']) {
  const html=renderAssessmentEditor({profile:{...profile,sexo:sex},assessment,editing:true});
  const triggers=[...html.matchAll(/<button\b[^>]*data-assessment-section-open="([^"]+)"[^>]*>/g)];
  const dialogs=[...html.matchAll(/<dialog\b[^>]*id="([^"]+)"[^>]*data-assessment-section="([^"]+)"[^>]*aria-labelledby="([^"]+)"[^>]*>/g)];
  eq(triggers.length,4,'four section buttons');eq(dialogs.length,4,'four native dialogs');
  eq(new Set(dialogs.map(d=>d[1])).size,4,'unique dialog IDs');
  eq(new Set(dialogs.map(d=>d[3])).size,4,'unique dialog title IDs');
  for(const dialog of dialogs) {
    const trigger=triggers.find(t=>t[1]===dialog[2]);
    ok(trigger?.[0].includes(`aria-controls="${dialog[1]}"`),'trigger controls matching dialog');
    ok(trigger?.[0].includes('aria-haspopup="dialog"'),'trigger identifies dialog popup');
    ok(html.includes(`<h2 id="${dialog[3]}">`),'dialog labelled by existing heading');
  }
  eq((html.match(/<form\b/g)||[]).length,1,'one form, no nested forms');
  ok(/<form\b[^>]*data-assessment-form[^>]*novalidate/.test(html),'global native validation replaced by explicit section validation');
  ok(!/<details\b|<summary\b/.test(html),'no old disclosure sections');
  const formBody=html.slice(html.indexOf('<form'),html.indexOf('</form>'));
  eq((formBody.match(/<dialog\b/g)||[]).length,4,'all dialogs stay inside assessment form');
  const names=[...formBody.matchAll(/<(?:input|select|textarea)\b[^>]*name="([^"]+)"/g)].map(m=>m[1]).sort();
  eq(names,expectedNames,'all existing field names preserved');
  for(const [key,value] of Object.entries(assessment)) {
    if(!expectedNames.includes(key)||['observacoes','protocolo_cintura'].includes(key))continue;
    const tag=[...formBody.matchAll(/<input\b[^>]*>/g)].map(m=>m[0]).find(t=>t.includes(`name="${key}"`));
    ok(tag?.includes(`value="${value}"`),`current ${key} value preserved`);
  }
  ok(/<select[^>]*name="protocolo_cintura"[^>]*required/.test(html),'protocol remains required');
  ok(/value="navy" selected/.test(html),'current protocol preserved');
  ok(html.includes('>Texto preservado</textarea>'),'textarea value preserved');
  eq((html.match(/type="submit"/g)||[]).length,1,'only Registrar/Salvar submits whole form');
}
const fresh=renderAssessmentEditor({profile});
ok(/value="who" selected/.test(fresh),'new assessment keeps WHO default');
const legacy=renderAssessmentEditor({profile,editing:true,assessment:{...assessment,protocolo_cintura:null}});
ok(/value="" selected/.test(legacy),'legacy protocol remains unknown');

// Minimal controlled DOM: event routing, native validation state, focus and native close timing.
class Element {
  constructor(tagName, data={}, parent=null) {
    this.tagName=tagName.toUpperCase();this.dataset=data;this.parent=parent;this.children=[];
    this.listeners=new Map();this.attributes=new Map();this.open=false;this.isConnected=true;
    this.willValidate=false;this.validity={valid:true};this.value='';this.focusCount=0;this.reports=0;
    if(parent)parent.children.push(this);
    const styles=new Map([['opacity','0.6'],['transform','scale(1)']]);
    this.style={getPropertyValue:n=>styles.get(n)||'',getPropertyPriority:()=>'',setProperty:(n,v)=>styles.set(n,v),removeProperty:n=>styles.delete(n)};
  }
  matches(selector) {
    const keys={'[data-assessment-form]':'assessmentForm','[data-assessment-section]':'assessmentSection','[data-assessment-section-open]':'assessmentSectionOpen','[data-assessment-section-close]':'assessmentSectionClose','[data-assessment-section-done]':'assessmentSectionDone','[data-assessment-section-panel]':'assessmentSectionPanel'};
    return keys[selector]?Object.hasOwn(this.dataset,keys[selector]):this.tagName.toLowerCase()===selector.trim();
  }
  querySelectorAll(selector){return this.children.flatMap(c=>[(selector.split(',').some(s=>c.matches(s.trim()))?c:null),...c.querySelectorAll(selector)]).filter(Boolean);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){for(let node=this;node;node=node.parent)if(node.matches(selector))return node;return null;}
  contains(node){for(;node;node=node.parent)if(node===this)return true;return false;}
  addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
  removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
  emit(type,extra={}) {const event={target:this,currentTarget:this,key:'',defaultPrevented:false,isComposing:false,preventDefault(){this.defaultPrevented=true;},...extra};for(const fn of this.listeners.get(type)||[])fn(event);return event;}
  focus(){this.ownerDocument.activeElement=this;this.focusCount++;}
  reportValidity(){this.reports++;return this.validity.valid;}
  showModal(){this.open=true;}
  close(){this.open=false;queueMicrotask(()=>this.emit('close'));}
  setAttribute(n,v){this.attributes.set(n,v);if(n==='open')this.open=true;}
  removeAttribute(n){this.attributes.delete(n);if(n==='open')this.open=false;}
}
function setup({reduced=false}={}) {
  const doc={activeElement:null};
  const form=new Element('form',{assessmentForm:''});const groups={};
  for(const key of ['balance','tape','folds','notes']) {
    const trigger=new Element('button',{assessmentSectionOpen:key},form);
    const dialog=new Element('dialog',{assessmentSection:key},form);
    const panel=new Element('div',{assessmentSectionPanel:''},dialog);panel.animate=()=>{};
    const field=new Element(key==='notes'?'textarea':'input',{},panel);field.willValidate=true;field.value=`preserved ${key}`;
    const close=new Element('button',{assessmentSectionClose:''},panel);
    const done=new Element('button',{assessmentSectionDone:''},panel);
    groups[key]={trigger,dialog,panel,field,close,done};
  }
  const assignOwner=node=>{node.ownerDocument=doc;node.children.forEach(assignOwner);};assignOwner(form);
  form.elements=Object.values(groups).map(g=>g.field);
  const media=new Element('media');media.matches=reduced;
  const animations=[];
  const animate=(panel)=>{
    let resolve;const finished=new Promise(yes=>resolve=yes);
    panel.style.setProperty('opacity','1');panel.style.setProperty('transform','translateY(0px)');
    const controls={finished,canceled:0,cancel(){this.canceled++;},resolve};animations.push(controls);return controls;
  };
  const binding=bindAssessmentSections(form,{animate,matchMedia:()=>media});
  return {form,groups,doc,media,animations,binding,click(target){return form.emit('click',{target});},key(target,key='Enter',extra={}){return form.emit('keydown',{target,key,...extra});}};
}
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
const h=setup();const {balance,tape,folds,notes}=h.groups;
balance.field.validity.valid=false;tape.field.validity.valid=false;
eq(h.binding.validate(),false,'global validation refuses closed invalid controls');
eq(balance.dialog.open,true,'first invalid control opens its section');
eq(tape.dialog.open,false,'only first invalid section opens');
eq(balance.field.reports,1,'report native validity after making field visible');
eq(h.doc.activeElement,balance.field,'focus first invalid field');
const invalidDone=h.click(balance.done);
eq(invalidDone.defaultPrevented,true,'Concluir is not submit');
eq(balance.dialog.open,true,'invalid section stays open');
eq(balance.field.reports,2,'Concluir reports current section error');
eq(tape.field.reports,0,'Concluir does not report errors from another section');
balance.field.validity.valid=true;
h.click(balance.done);await flush();
eq(balance.dialog.open,false,'valid current section closes even if another section is invalid');
eq(h.doc.activeElement,balance.trigger,'Concluir restores focus to its opener');
eq(h.binding.validate(),false,'global save still refuses another closed invalid section');
eq(tape.dialog.open,true,'global save opens next invalid section');
eq(tape.field.reports,1,'hidden invalid control reported after section opens');
tape.field.value='edited tape value';
h.click(tape.close);await flush();
eq(tape.dialog.open,false,'close button closes section');
eq(tape.field.value,'edited tape value','close preserves input value');
eq(h.doc.activeElement,tape.trigger,'close returns focus');
h.click(folds.trigger);folds.field.value='edited fold value';
h.click(folds.dialog);await flush();
eq(folds.dialog.open,false,'backdrop closes dialog');
eq(folds.field.value,'edited fold value','backdrop does not reset input');
eq(h.doc.activeElement,folds.trigger,'backdrop restores focus');
h.click(notes.trigger);notes.field.value='first line';
const textareaEnter=h.key(notes.field);
eq(textareaEnter.defaultPrevented,false,'textarea Enter remains newline');
eq(notes.dialog.open,true,'textarea Enter does not close dialog');
const escape=notes.dialog.emit('cancel');
eq(escape.defaultPrevented,false,'Escape retains native cancellation');
notes.dialog.close();await flush();
eq(notes.dialog.open,false,'native Escape closes section');
eq(notes.field.value,'first line','Escape preserves textarea');
eq(h.doc.activeElement,notes.trigger,'Escape restores opener focus');
h.click(balance.trigger);
const composing=h.key(balance.field,'Enter',{isComposing:true});
eq(composing.defaultPrevented,false,'composition Enter is not intercepted');
eq(balance.dialog.open,true,'composition does not complete section');
const enter=h.key(balance.field);
eq(enter.defaultPrevented,true,'Enter on input cannot submit global assessment');
await flush();eq(balance.dialog.open,false,'Enter concludes only valid current section');
const externalInput=new Element('input',{},h.form);externalInput.ownerDocument=h.doc;
eq(h.key(externalInput).defaultPrevented,false,'outside section input Enter left to form semantics');
tape.field.validity.valid=true;
eq(h.binding.validate(),true,'all valid fields allow explicit global save');

// Motion cleanup: no styles leak after finish/cancel, and reduced motion skips animations.
const m=setup();const mg=m.groups.balance;
m.click(mg.trigger);
eq(m.animations.length,1,'normal open animates panel once');
eq(mg.panel.style.getPropertyValue('opacity'),'1','animation can set inline opacity');
m.animations[0].resolve();await flush();
eq(mg.panel.style.getPropertyValue('opacity'),'0.6','finish restores previous opacity');
eq(mg.panel.style.getPropertyValue('transform'),'scale(1)','finish restores previous transform');
m.click(mg.close);await flush();m.click(mg.trigger);
eq(m.animations.length,2);
m.media.matches=true;m.media.emit('change');
eq(m.animations[1].canceled,1,'switching reduced motion cancels active animation');
eq(mg.panel.style.getPropertyValue('opacity'),'0.6','cancel restores styles');
m.click(mg.close);await flush();m.click(mg.trigger);
eq(m.animations.length,2,'opening with reduced motion does not animate');
const reduced=setup({reduced:true});reduced.click(reduced.groups.balance.trigger);
eq(reduced.animations.length,0,'initial reduced motion skips animation');
reduced.binding.destroy();await flush();
eq(reduced.groups.balance.dialog.open,false,'destroy closes active modal');
eq(reduced.binding.validate(),false,'destroyed binding cannot validate stale form');
const listened=[reduced.form,reduced.media,...Object.values(reduced.groups).map(g=>g.dialog)];
for(const element of listened)eq([...element.listeners.values()].reduce((n,s)=>n+s.size,0),0,'destroy removes every installed listener');
reduced.click(reduced.groups.balance.trigger);
eq(reduced.groups.balance.dialog.open,false,'destroyed listeners cannot reopen modal');
reduced.binding.destroy();
const canceled=setup();const cg=canceled.groups.balance;
canceled.click(cg.trigger);canceled.binding.destroy();await flush();
eq(canceled.animations[0].canceled,1,'destroy cancels animation');
eq(cg.panel.style.getPropertyValue('opacity'),'0.6','destroy restores inline styles');
canceled.animations[0].resolve();await flush();
eq(cg.panel.style.getPropertyValue('opacity'),'0.6','late animation completion cannot reapply stale styles');
eq(bindAssessmentSections(null).validate(),true,'no assessment form is a harmless no-op');
const selectCase=setup();const selectGroup=selectCase.groups.tape;
selectGroup.field.tagName='SELECT';selectGroup.field.validity.valid=false;
selectCase.click(selectGroup.trigger);
const selectEnter=selectCase.key(selectGroup.field);
eq(selectEnter.defaultPrevented,true,'Enter on select cannot submit global assessment');
eq(selectGroup.dialog.open,true,'invalid select remains visible for correction');
eq(selectGroup.field.reports,1,'select Enter reports section validity');
selectCase.binding.destroy();
const fallback=setup({reduced:true});const fg=fallback.groups.balance;
fg.dialog.showModal=undefined;fg.dialog.close=undefined;fg.field.validity.valid=false;
eq(fallback.binding.validate(),false,'progressive fallback still refuses invalid global save');
eq(fg.dialog.open,true,'fallback exposes closed invalid controls via open attribute');
eq(fg.field.reports,1,'fallback reports visible invalid control');
fallback.click(fg.close);
eq(fg.dialog.open,false,'fallback close removes open attribute');
eq(fallback.doc.activeElement,fg.trigger,'fallback close restores focus');
fallback.binding.destroy();
// Registry lifecycle: rendering another page must release form-capturing media listeners.
const listenerCount=element=>[...element.listeners.values()].reduce((n,s)=>n+s.size,0);
const root=new Element('main');
const rootFirst=setup();const rootSecond=setup({reduced:true});
for(const item of [rootFirst,rootSecond]){item.form.parent=root;root.children.push(item.form);item.click(item.groups.balance.trigger);}
eq(rootFirst.media.listeners.get('change')?.size,1,'first bound form has one media listener');
eq(rootSecond.media.listeners.get('change')?.size,1,'second bound form has one media listener');
destroyAssessmentSections(root);await flush();
for(const item of [rootFirst,rootSecond]) {
  eq(item.binding.validate(),false,'root cleanup invalidates old validator');
  eq(item.groups.balance.dialog.open,false,'root cleanup closes active modal');
  eq(listenerCount(item.media),0,'root cleanup releases form-capturing MediaQueryList listener');
  eq(listenerCount(item.form),0,'root cleanup releases delegated listeners');
  for(const group of Object.values(item.groups))eq(listenerCount(group.dialog),0,'root cleanup releases dialog listeners');
  item.click(item.groups.balance.trigger);
  eq(item.groups.balance.dialog.open,false,'click after root cleanup cannot reopen stale dialog');
}
destroyAssessmentSections(root);destroyAssessmentSections(rootFirst.form);
const emptyRoot=new Element('main');
destroyAssessmentSections(emptyRoot);destroyAssessmentSections(null);destroyAssessmentSections(undefined);
ok(true,'empty/detached/repeated root cleanup is safe');

const rebound=setup();const firstBinding=rebound.binding;
rebound.click(rebound.groups.tape.trigger);
const newMedia=new Element('media');newMedia.matches=true;
const secondBinding=bindAssessmentSections(rebound.form,{animate(){throw Error('reduced motion must skip');},matchMedia:()=>newMedia});
await flush();
eq(firstBinding.validate(),false,'binding a form again invalidates earlier validator');
eq(rebound.groups.tape.dialog.open,false,'rebinding closes previous modal');
eq(listenerCount(rebound.media),0,'rebinding removes earlier media listener');
eq(newMedia.listeners.get('change')?.size,1,'rebinding installs exactly one new media listener');
eq(rebound.form.listeners.get('click')?.size,1,'rebinding does not duplicate delegated click listeners');
rebound.groups.balance.field.validity.valid=false;
eq(secondBinding.validate(),false,'new binding validates current fields');
eq(rebound.groups.balance.dialog.open,true,'new binding still opens invalid section');
eq(rebound.groups.balance.field.reports,1,'new binding reports current validity');
rebound.groups.balance.field.validity.valid=true;
eq(secondBinding.validate(),true,'new validator works after correction');
firstBinding.destroy();
eq(secondBinding.validate(),true,'late old destroy cannot invalidate replacement binding');
destroyAssessmentSections(rebound.form);await flush();
eq(secondBinding.validate(),false,'cleanup accepts form itself as root');
eq(rebound.groups.balance.dialog.open,false,'direct form cleanup closes replacement modal');
eq(listenerCount(newMedia),0,'direct form cleanup releases replacement media listener');
eq(listenerCount(rebound.form),0,'direct form cleanup removes replacement listeners');
destroyAssessmentSections(rebound.form);
// Native close events are queued: an old close must not steal focus from a reopened dialog.
const closeRace=setup();const raceGroup=closeRace.groups.balance;
closeRace.click(raceGroup.trigger);
const raceMedia=new Element('media');raceMedia.matches=true;
const raceBinding=bindAssessmentSections(closeRace.form,{matchMedia:()=>raceMedia});
closeRace.click(raceGroup.trigger);
eq(raceGroup.dialog.open,true,'replacement binding reopens section before old close event');
await flush();
eq(raceGroup.dialog.open,true,'queued old close does not affect reopened modal');
eq(raceGroup.trigger.focusCount,0,'queued old close cannot steal focus from reopened modal');
closeRace.click(raceGroup.close);await flush();
eq(raceGroup.trigger.focusCount,1,'current close restores opener focus exactly once');
destroyAssessmentSections(closeRace.form);
eq(raceBinding.validate(),false);
console.log(`Resultado: ${checks} verificações de markup e diálogos da avaliação aprovadas; FormData/foco real requerem navegador.`);
