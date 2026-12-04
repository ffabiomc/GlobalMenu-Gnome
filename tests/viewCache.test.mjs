import test from 'node:test';
import assert from 'node:assert/strict';
import {ViewCache} from '../extension/viewCache.js';

test('reject invalid limits', () => {
    for (const n of [0, -1, 1.5, NaN]) assert.throws(() => new ViewCache(n, () => {}), RangeError);
});
test('evict oldest entry exactly once', () => {
    const disposed = [];
    const cache = new ViewCache(2, (key, value) => disposed.push([key, value]));
    cache.set('a', 1); cache.set('b', 2); cache.set('c', 3);
    assert.deepEqual(cache.keys(), ['b', 'c']);
    assert.deepEqual(disposed, [['a', 1]]);
});
test('take transfers ownership without disposal', () => {
    const cache = new ViewCache(1, () => assert.fail('unexpected disposal'));
    const entry = {};
    cache.set('a', entry);
    assert.equal(cache.take('a'), entry);
    assert.equal(cache.take('a'), null);
    cache.clear();
});
test('replacement disposes old entry but not identical object', () => {
    const disposed = [];
    const cache = new ViewCache(2, (_, value) => disposed.push(value));
    const a = {}, b = {};
    cache.set('a', a); cache.set('a', a); cache.set('a', b);
    assert.deepEqual(disposed, [a]);
    assert.equal(cache.take('a'), b);
});
test('reinsert refreshes eviction order', () => {
    const cache = new ViewCache(2, () => {});
    const a = {};
    cache.set('a', a); cache.set('b', {}); cache.set('a', a); cache.set('c', {});
    assert.deepEqual(cache.keys(), ['a', 'c']);
});
test('clear and repeated eviction dispose each entry once', () => {
    const disposed = [];
    const cache = new ViewCache(8, key => disposed.push(key));
    cache.set('a', {}); cache.set('b', {});
    cache.evict('a'); cache.evict('a'); cache.clear(); cache.clear();
    assert.deepEqual(disposed, ['a', 'b']);
    assert.equal(cache.size, 0);
});
