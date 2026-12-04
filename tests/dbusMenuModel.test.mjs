import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMenu} from '../extension/dbusMenuModel.js';
const variant = value => ({deepUnpack: () => value});
test('empty Electron submenu is retained as a branch', () => {
    const root = normalizeMenu([0, {}, [variant([92, {'children-display': variant('submenu'), label: variant('_File')}, []])]]);
    assert.deepEqual(root[2][0], [92, {'children-display': 'submenu', label: '_File', submenu: true}, []]);
});
test('loaded commands retain disabled state and shortcuts', () => {
    const root = normalizeMenu([92, {'children-display': 'submenu'}, [[116, {enabled: variant(false), shortcut: variant([['Control','s']])}, []]]]);
    assert.deepEqual(root[2][0], [116, {enabled: false, shortcut: [['Control','s']], submenu: false}, []]);
});
test('oversized layouts are rejected', () => {
    assert.throws(() => normalizeMenu([0, {}, [[1, {}, []]]], 0, {remaining: 1}), /limit/);
});
test('invalid nodes are rejected', () => {
    assert.throws(() => normalizeMenu(['92', {}, []]), /Invalid/);
});
