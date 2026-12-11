import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const backend=fs.readFileSync(new URL('../plugins/weave-kit/index.mjs',import.meta.url),'utf8');
const validation=backend.slice(backend.indexOf('function fields('),backend.indexOf('function read('));
const v=vm.runInNewContext(validation+';validSlots');
const g=()=>({enabled:true,mode:0,text:'body',keys:''});const slot=()=>({id:'a',title:'slot',fields:Array(6).fill(''),groups:[g(),g(),g()]});
test('legacy and additional entries validate while duplicate IDs and invalid categories fail',()=>{const s=slot();assert.equal(v([s]),true);s.groups.push({...g(),uid:3,category:0});assert.equal(v([s]),true);s.groups.push({...g(),uid:3,category:1});assert.equal(v([s]),false);s.groups.pop();s.groups[3].category=7;assert.equal(v([s]),false)});
test('separate entries retain one outlet per category and stable IDs after deletion',()=>{
 const source=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8');const a=source.indexOf('function groupCategory('),b=source.indexOf('const records=',a);
 const s=slot();s.groups.push({...g(),uid:5,category:0},{...g(),uid:9,category:1});
 const env={outlets:['per','kink','NPC'],matchingOutlets:()=>new Set(['per','kink','NPC']),active:()=>s,records:new Map([['a',{lorebookName:'test'}]]),current:()=>({avatar:'a'}),newWorldInfoEntryTemplate:{},world_info_position:{outlet:7},structuredClone};vm.createContext(env);vm.runInContext(source.slice(a,b)+source.slice(source.indexOf('function slotEntries()'),source.indexOf('const virtualLore=')),env);
 let entries=env.slotEntries();assert.equal(entries[3].outletName,'per');assert.equal(entries[4].outletName,'kink');assert.equal(entries[3].comment,'성격 2');s.groups.splice(3,1);entries=env.slotEntries();assert.equal(entries[3].uid,9);assert.equal(entries[3].outletName,'kink');
});
