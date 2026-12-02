import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../extension/atspiPolicy.js', import.meta.url), 'utf8');
const {canActivate, hasState} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const valid = {sameWindow:true,sameOwner:true,role:'menu item',states:[(1<<8)|(1<<24),0],actionName:'click'};
test('valid menu action',()=>assert.equal(canActivate(valid),true));
test('reject unrelated or disabled actions',()=>{
    for(const patch of [{sameWindow:false},{sameOwner:false},{role:'text'},{states:[0]},{actionName:'delete'}])
        assert.equal(canActivate({...valid,...patch}),false);
});
test('state word boundaries',()=>assert.equal(hasState([0,1],32),true));
test('reject busy, defunct, stale and submenu states', () => {
    for (const index of [3, 6, 9, 27, 42]) {
        const states = [valid.states[0], 0];
        states[index >>> 5] |= 1 << (index & 31);
        assert.equal(canActivate({...valid, states}), false, 'state ' + index);
    }
});
test('ordinary checked and focused menu items remain actionable', () => {
    assert.equal(canActivate({...valid, role:'check menu item', states:[valid.states[0] | (1<<4) | (1<<12),0]}), true);
});

test('reject malformed state bitsets', () => {
    for (const states of [null, [], [valid.states[0]], [valid.states[0], -1], [valid.states[0], 4294967296], [String(valid.states[0]), 0], [valid.states[0], 0, 0]])
        assert.equal(canActivate({...valid, states}), false);
    assert.equal(hasState(null, 8), false);
    assert.equal(hasState([1, 0], 64), false);
});
