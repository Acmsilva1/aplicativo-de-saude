/** Cache request tests: no networking, timers, storage, or real waits. */
import assert from 'node:assert/strict';
import { createRequestCache } from '../features/requestCache.js';

let checks = 0;
const eq = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const ok = (condition, message) => { assert.ok(condition, message); checks++; };
const rejects = async (promise, error) => { await assert.rejects(promise, error); checks++; };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

let time = 0;
let calls = 0;
const cache = createRequestCache({ ttlMs: 30, maxEntries: 2, now: () => time });
const source = { rows: [{ name: 'original' }] };
const wait = deferred();
const first = cache.get('a', () => { calls++; return wait.promise; });
const second = cache.get('a', () => { calls++; throw new Error('must coalesce'); });
await Promise.resolve();
eq(calls, 1, 'concurrent consumers share one loader');
time = 100; // TTL starts at completion, not at request start.
wait.resolve(source);
const [left, right] = await Promise.all([first, second]);
eq(left, source);
ok(left !== right && left.rows !== right.rows && left.rows[0] !== right.rows[0], 'consumers have independent nested objects');
left.rows[0].name = 'first mutation';
eq(right.rows[0].name, 'original', 'one consumer cannot mutate another');
source.rows[0].name = 'loader mutation';
const hit = await cache.get('a', () => { calls++; return null; });
eq(hit.rows[0].name, 'original', 'loader cannot mutate cached snapshot');
hit.rows[0].name = 'cached consumer mutation';
eq((await cache.get('a', () => null)).rows[0].name, 'original', 'cache hits are cloned');
time = 129;
eq((await cache.get('a', () => null)).rows[0].name, 'original', 'valid immediately before TTL boundary');
eq(calls, 1, 'long loader duration does not shorten TTL');
time = 130;
eq(await cache.get('a', () => { calls++; return null; }), null, 'expires exactly at TTL boundary');
eq(calls, 2);
eq(await cache.get('a', () => { throw new Error('null should be cached'); }), null, 'null is a valid cache value');
for (const [key, value] of [['empty-object', {}], ['empty-array', []], ['zero', 0], ['false', false], ['empty-string', '']]) {
  eq(await cache.get(key, () => value), value);
  eq(await cache.get(key, () => { throw new Error('empty JSON should be cached'); }), value, 'empty JSON is cached');
}

cache.clear();
let failures = 0;
await rejects(cache.get('error', () => { failures++; return Promise.reject(new Error('network')); }), /network/);
await rejects(cache.get('error', () => { failures++; throw new Error('synchronous'); }), /synchronous/);
eq(failures, 2, 'neither async nor synchronous errors are cached');
eq(await cache.get('error', () => { failures++; return { recovered: true }; }), { recovered: true });
eq(failures, 3, 'next request retries after errors');

// Clear during a request must not let the old result overwrite or remove a newer request.
cache.clear();
const stale = deferred();
const fresh = deferred();
const oldRequest = cache.get('race', () => stale.promise);
await Promise.resolve();
cache.clear();
let freshCalls = 0;
const newRequest = cache.get('race', () => { freshCalls++; return fresh.promise; });
await Promise.resolve();
stale.resolve({ version: 'old' });
eq(await oldRequest, { version: 'old' }, 'original caller may receive its completed request');
const joinedFresh = cache.get('race', () => { freshCalls++; return { version: 'unexpected' }; });
fresh.resolve({ version: 'new' });
eq(await newRequest, { version: 'new' });
eq(await joinedFresh, { version: 'new' }, 'old cleanup cannot delete newer in-flight key');
eq(freshCalls, 1);
eq(await cache.get('race', () => { throw new Error('new result should be cached'); }), { version: 'new' });

// Reverse completion order also cannot repopulate an invalidated cache.
cache.clear();
const late = deferred();
const lateOld = cache.get('reverse', () => late.promise);
await Promise.resolve();
cache.clear();
eq(await cache.get('reverse', () => ({ version: 'fresh' })), { version: 'fresh' });
late.resolve({ version: 'late stale' });
await lateOld;
eq(await cache.get('reverse', () => ({ version: 'wrong' })), { version: 'fresh' }, 'late old completion cannot overwrite cache');
cache.clear();
eq(await cache.get('reverse', () => ({ version: 'after clear' })), { version: 'after clear' }, 'clear removes completed entries');

const lru = createRequestCache({ ttlMs: 100, maxEntries: 2, now: () => 0 });
await lru.get('a', () => 'a1');
await lru.get('b', () => 'b1');
eq(await lru.get('a', () => 'a2'), 'a1', 'hit promotes entry');
await lru.get('c', () => 'c1');
eq(await lru.get('a', () => 'a3'), 'a1', 'recently read entry survives eviction');
eq(await lru.get('b', () => 'b2'), 'b2', 'least recently used entry is evicted');

const defaults = createRequestCache({ now: () => time });
for (let index = 0; index < 41; index++) await defaults.get(index, () => index);
eq(await defaults.get(0, () => 'evicted'), 'evicted', 'default maxEntries is 40');
let defaultCalls = 0;
await defaults.get('ttl', () => ++defaultCalls);
time += 29_999;
eq(await defaults.get('ttl', () => ++defaultCalls), 1, 'default TTL before boundary');
time += 1;
eq(await defaults.get('ttl', () => ++defaultCalls), 2, 'default TTL is 30 seconds');
const noTtl = createRequestCache({ ttlMs: 0, now: () => 0 });
eq(await noTtl.get('a', () => 1), 1);
eq(await noTtl.get('a', () => 2), 2, 'zero TTL expires immediately');
for (const maxEntries of [0, -1, 1.5, Infinity, NaN]) { assert.throws(() => createRequestCache({ maxEntries }), RangeError); checks++; }
for (const ttlMs of [-1, Infinity, NaN]) { assert.throws(() => createRequestCache({ ttlMs }), RangeError); checks++; }
assert.throws(() => createRequestCache({ now: 1 }), TypeError); checks++;
console.log(`Resultado: ${checks} verificações do cache aprovadas, sem rede ou esperas reais.`);
