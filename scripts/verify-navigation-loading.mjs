/** Integration of the real request/load/navigate functions with fake transport and timers.
 * No real accounts, network, browser, storage, or sleeps. Motion rendering is not tested here.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequestCache } from '../features/requestCache.js';

const source = await readFile(new URL('../features/app.js', import.meta.url), 'utf8');
function between(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `source anchors missing: ${start}`);
  return source.slice(from, to);
}
const realFunctions = [
  between('async function request(url,options={})', 'const mutate='),
  between('function beginLoading(', 'const emptySessionState='),
  between('async function load(module,targetId=', 'async function action('),
].join('\n');
const createFunctions = new Function('deps', `
const {state,responseCache,fetch,setTimeout,clearTimeout,app,showBusyStatus,render,saves,flushWaterBuffer,hydrateDietsFromCache,writeDietsCache,dietsHaveStructure}=deps;
${realFunctions}
return {request,load,navigate};
`);
let checks = 0;
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const ok = (condition, message) => { assert.ok(condition, message); checks++; };
const rejected = async (promise, pattern) => { await assert.rejects(promise, pattern); checks++; };
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const urls = {
  users: '/api/saude?resource=professor-users',
  templates: '/api/saude?resource=professor-portfolio',
  foods: '/api/saude?resource=professor-alimentos',
  session: '/api/auth?resource=session',
  accounts: '/api/auth?resource=accounts',
  metrics: '/api/auth?resource=observability',
};
function harness() {
  let time = 0, nextTimer = 0;
  const timers = new Map();
  const calls = [];
  const routes = new Map();
  const state = {
    user: { id: 'fake-professor', role: 'professor' }, module: 'home', loading: false,
    loadingTitle: '', loadingDetail: '', notice: '', moduleError: '',
    accounts: [], accountsLoaded: false, profiles: [], profilesLoaded: false,
    templates: [], templatesLoaded: false, foods: [], foodsLoaded: false,
    diets: [], diet: null, selectedUserId: '', assessments: [], assessment: null,
  };
  const fixtures = {
    [urls.users]: { users: [{ id: 'fake-student', name: 'Pessoa fictícia' }] },
    [urls.templates]: { templates: [{ id: 'fake-template', titulo: 'Modelo fictício' }] },
    [urls.foods]: { foods: [{ id: 'fake-food', item: 'Alimento fictício' }] },
    [urls.session]: { user: { id: 'fake-professor', role: 'professor' } },
    [urls.accounts]: { accounts: [] }, [urls.metrics]: { total: 0 },
  };
  const attrs = new Map();
  const screen = { mounted: true };
  const app = { inert: false, screen, setAttribute(k,v){attrs.set(k,v);}, removeAttribute(k){attrs.delete(k);} };
  let renders = 0, busyShown = 0, busyDismissed = 0;
  const deps = {
    state, app, responseCache: createRequestCache({ now: () => time }),
    setTimeout(fn, ms) { const id=++nextTimer;timers.set(id,{fn,ms});return id; },
    clearTimeout(id) { timers.delete(id); },
    async fetch(url, options) {
      calls.push({ url, method: options.method || 'GET' });
      const handler = routes.get(url);
      const payload = handler ? await handler(options) : { data: fixtures[url] || { ok: true } };
      const status = payload.status || 200;
      return { ok: status >= 200 && status < 300, status, async json(){return structuredClone(payload.data);} };
    },
    showBusyStatus() { busyShown++;let dismissed=false;return () => {if(!dismissed){busyDismissed++;dismissed=true;}}; },
    render() { renders++;app.screen={ mounted:true,module:state.module }; },
    saves: { async idle(){} }, async flushWaterBuffer(){},
    hydrateDietsFromCache(){return null;}, writeDietsCache(){}, dietsHaveStructure(){return false;},
  };
  return {
    ...createFunctions(deps), state, app, attrs, screen, routes, fixtures, calls, deps,
    count(url, method='GET') {return calls.filter(c=>c.url===url&&c.method===method).length;},
    get renders(){return renders;}, get busyShown(){return busyShown;},get busyDismissed(){return busyDismissed;},
    advance(ms){time+=ms;},
    fire(ms){for(const [id,timer] of [...timers])if(timer.ms===ms){timers.delete(id);timer.fn();}},
    hasTimer(ms){return [...timers.values()].some(t=>t.ms===ms);},
  };
}

// Navigating common pages uses the same in-memory data and loads catalog only when needed.
const data = harness();
await data.load('home');
eq(data.count(urls.users),1,'home loads professor users once');
eq(data.count(urls.templates),1,'home loads portfolio once');
eq(data.count(urls.foods),0,'home does not fetch food catalog');
ok(data.state.profilesLoaded&&data.state.templatesLoaded,'loaded flags are set');
await data.load('users');
await data.load('home');
eq(data.count(urls.users),1,'home/users/home within TTL share users request');
eq(data.count(urls.templates),1,'portfolio retained through navigation');
eq(data.count(urls.foods),0,'home/users navigation does not fetch catalog');
await data.load('foods-catalog');
eq(data.count(urls.foods),1,'catalog fetched when catalog opens');
const foods = structuredClone(data.state.foods);
await data.load('home');
eq(data.state.foods,foods,'home keeps existing catalog data');
eq(data.count(urls.users),1,'catalog/home still within users TTL');
eq(data.count(urls.foods),1,'home does not repeat food query');
await data.request('/api/saude?resource=professor-dieta',{method:'POST',body:'{}'});
await data.load('home');
eq(data.count(urls.users),2,'POST invalidates cached home users');
eq(data.state.profiles,data.fixtures[urls.users].users,'home still receives users after invalidation');
data.advance(30_000);
await data.load('home');
eq(data.count(urls.users),3,'home users refreshed at TTL boundary');

// Only explicitly selected GET resources are reused. Session always reaches transport.
const requests = harness();
await requests.request(urls.session);
await requests.request(urls.session);
eq(requests.count(urls.session),2,'session is never cached');
for(const resource of ['/api/auth?resource=privacy-export','/api/auth?resource=unknown']) {
  await requests.request(resource);await requests.request(resource);
  eq(requests.count(resource),2,'other auth endpoints are never cached');
}
for(const resource of [urls.accounts,urls.metrics]) {
  await requests.request(resource);await requests.request(resource);
  eq(requests.count(resource),1,'accounts/observability GET may reuse responses');
}
let fail = true;
requests.routes.set(urls.users,()=>fail?{status:500,data:{error:'synthetic failure'}}:{data:requests.fixtures[urls.users]});
await rejected(requests.request(urls.users),/synthetic failure/);
fail=false;
await requests.request(urls.users);
eq(requests.count(urls.users),2,'failed GET is retried instead of cached');
await requests.request(urls.users);
eq(requests.count(urls.users),2,'successful retry is cached');
requests.routes.set(urls.session,()=>({status:401,data:{error:'synthetic expired session'}}));
await rejected(requests.request(urls.session),/synthetic expired session/);
await requests.request(urls.users);
eq(requests.count(urls.users),3,'401 clears existing health cache');
requests.routes.set(urls.session,()=>({status:403,data:{error:'synthetic forbidden'}}));
await rejected(requests.request(urls.session),/synthetic forbidden/);
await requests.request(urls.users);
eq(requests.count(urls.users),4,'403 clears existing health cache');

// A fast navigation preserves current screen until data has arrived and does not flash busy UI.
const fast = harness();
let afterFast = 0;
const fastNavigation = fast.navigate('users','',()=>afterFast++);
eq(fast.state.loading,true,'loading guard set synchronously');
eq(fast.app.inert,true,'old screen becomes inert during navigation');
eq(fast.attrs.get('aria-busy'),'true','old screen is marked busy');
eq(fast.app.screen,fast.screen,'old screen remains mounted before data');
eq(fast.renders,0,'no render before await');
eq(fast.busyShown,0,'no immediate busy overlay');
await fastNavigation;
eq(fast.state.loading,false,'fast completion clears loading guard');
eq(fast.app.inert,false,'fast completion restores inert state');
eq(fast.attrs.has('aria-busy'),false,'fast completion removes aria busy');
eq(fast.renders,1,'render once after completion');
eq(fast.busyShown,0,'fast completion never opens busy overlay');
eq(fast.hasTimer(150),false,'fast completion cancels busy timer');
eq(afterFast,1,'afterLoad callback executes once');

// Slow navigation reveals feedback only at threshold; repeated click is ignored.
const slow = harness();
const gate = deferred();
slow.routes.set(urls.users,async()=>({data:await gate.promise}));
let firstCallback=0, duplicateCallback=0;
const slowNavigation = slow.navigate('users','',()=>firstCallback++);
await Promise.resolve();await Promise.resolve();await Promise.resolve();
const repeated = slow.navigate('home','',()=>duplicateCallback++);
await repeated;
eq(duplicateCallback,0,'duplicate navigation does not run callback');
eq(slow.renders,0,'slow request does not remount screen before completion');
eq(slow.busyShown,0,'slow request waits for threshold');
slow.fire(150);
eq(slow.busyShown,1,'150ms threshold opens busy feedback');
eq(slow.app.screen,slow.screen,'busy feedback preserves previous screen');
gate.resolve(slow.fixtures[urls.users]);
await slowNavigation;
eq(firstCallback,1);
eq(slow.busyDismissed,1,'completion dismisses slow overlay');
eq(slow.state.loading,false);
eq(slow.app.inert,false);
eq(slow.renders,1);
eq(slow.count(urls.users),1,'duplicate click adds no request');

// Network failures handled by load also release busy state and render the error.
const errorPage = harness();
errorPage.routes.set(urls.users,()=>({status:500,data:{error:'synthetic page failure'}}));
const failedNavigation = errorPage.navigate('users');
errorPage.fire(150);
await failedNavigation;
eq(errorPage.state.moduleError,'synthetic page failure');
eq(errorPage.state.loading,false);
eq(errorPage.app.inert,false);
eq(errorPage.attrs.has('aria-busy'),false);
eq(errorPage.busyDismissed,1);
eq(errorPage.renders,1);

// An exception before load's own catch still runs navigate's finally.
const unexpected = harness();
unexpected.app.inert=true; // restore an existing inert state, rather than always force false.
unexpected.deps.saves.idle=async()=>{throw new Error('synthetic pending-save failure');};
let unexpectedCallback=0;
const unexpectedNavigation=unexpected.navigate('home','',()=>unexpectedCallback++);
unexpected.fire(150);
await rejected(unexpectedNavigation,/synthetic pending-save failure/);
eq(unexpectedCallback,0,'afterLoad not called for an unhandled load failure');
eq(unexpected.state.loading,false,'exception clears loading guard');
eq(unexpected.app.inert,true,'exception restores preexisting inert value');
eq(unexpected.attrs.has('aria-busy'),false);
eq(unexpected.busyDismissed,1);
eq(unexpected.renders,1,'failure renders once after cleanup');
console.log(`Resultado: ${checks} verificações de request/load/navigate reais aprovadas com transporte e relógio fictícios.`);
