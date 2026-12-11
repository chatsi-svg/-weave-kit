import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8');
const start=code.indexOf('const injectSlotEntries=');
const end=code.indexOf('let flushEditor=',start);
assert.ok(start>=0&&end>start);

test('late-loaded slot lore is visible before an existing consumer snapshots entries',()=>{
    const slot={world:'위브키트_A',uid:0,position:7,outletName:'per',constant:true,content:'성격'};
    const seen=[];
    const listeners=[lists=>seen.push(...lists.characterLore)];
    const events={
        makeFirst(event,handler){assert.equal(event,'loaded');listeners.unshift(handler);},
        on(){throw Error('Budget snapshot would miss the slot');},
    };
    vm.runInNewContext(code.slice(start,end),{events,e:{WORLDINFO_ENTRIES_LOADED:'loaded'},
        virtualLore:{sync(){}},slotEntries:()=>[slot]});
    const lists={characterLore:[],globalLore:[],chatLore:[],personaLore:[]};
    for(const listener of listeners)listener(lists);
    assert.equal(seen[0],slot);
    for(const listener of listeners)listener(lists);
    assert.equal(lists.characterLore.length,1);
});
