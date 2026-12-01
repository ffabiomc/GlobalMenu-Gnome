import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../extension/atspiPolicy.js', import.meta.url), 'utf8');
const {canActivate, hasState} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const valid = {sameWindow:true,sameOwner:true,role:'menu item',states:[(1<<8)|(1<<24)],actionName:'click'};
test('valid menu action',()=>assert.equal(canActivate(valid),true));
test('reject unrelated or disabled actions',()=>{
    for(const patch of [{sameWindow:false},{sameOwner:false},{role:'text'},{states:[0]},{actionName:'delete'}])
        assert.equal(canActivate({...valid,...patch}),false);
});
test('state word boundaries',()=>assert.equal(hasState([0,1],32),true));
