import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../index.js',import.meta.url),'utf8');
const start=source.indexOf('function outletNames('),end=source.indexOf('async function request(',start);
assert.ok(start>=0&&end>start);
function setup(){
 const context={mainApi:'openai',extensionPrompts:{}};
 const prompts=[];let on=true;
 const sandbox={ctx:()=>context,enabled:()=>on,outlets:['per','kink','NPC'],parsedOutlets:new WeakMap(),generationType:'normal',
  promptManager:{activeCharacter:{},getPromptsForCharacter:()=>prompts,shouldTrigger:(p,type)=>!p.disabled&&(!p.type||p.type===type)}};
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end),sandbox);
 return {context,prompts,match:(type='normal')=>Array.from(sandbox.matchingOutlets(type)),off:()=>{on=false;}};
}
test('a standard extension injection alone can request the kink outlet',()=>{
 const f=setup();
 f.context.extensionPrompts.ttotto={position:1,value:'[Kink Preferences]\n{{outlet::kink}}',depth:0};
 assert.deepEqual(f.match(),['kink']);
 f.prompts.push({content:'{{outlet::per}}'});
 assert.deepEqual(f.match(),['per','kink']);
});
test('cleared or changed extension prompts do not retain an earlier outlet',()=>{
 const f=setup();f.context.extensionPrompts.test={position:1,value:'{{outlet::kink}}'};
 assert.deepEqual(f.match(),['kink']);
 f.context.extensionPrompts.test.value='';assert.deepEqual(f.match(),[]);
 f.context.extensionPrompts.test.value='{{outlet::NPC}}';assert.deepEqual(f.match(),['NPC']);
 delete f.context.extensionPrompts.test;assert.deepEqual(f.match(),[]);
});
test('comments, non-injected outlet storage and disabled preset prompts cannot activate a slot',()=>{
 const f=setup();
 f.prompts.push({content:'{{outlet::per}}',disabled:true});
 f.context.extensionPrompts.comment={position:1,value:'{{// {{outlet::kink}} }}'};
 f.context.extensionPrompts.storage={position:-1,value:'{{outlet::NPC}}'};
 assert.deepEqual(f.match(),[]);
 f.context.extensionPrompts.comment.value='{{outlet::unknown}}';assert.deepEqual(f.match(),[]);
});
test('generation filters and the Weave Kit switch still control matching',()=>{
 const f=setup();f.prompts.push({content:'{{outlet::per}}',type:'continue'});
 assert.deepEqual(f.match(),[]);assert.deepEqual(f.match('continue'),['per']);
 f.context.extensionPrompts.test={position:1,value:'{{outlet::kink}}'};
 f.off();assert.deepEqual(f.match('continue'),[]);
});
test('the first generation loads slot state before a later interceptor registers an outlet',async()=>{
 const start=source.indexOf('events.on(e.GENERATION_AFTER_COMMANDS,'),end=source.indexOf('\ndocument.addEventListener',start);
 assert.ok(start>=0&&end>start);
 const records=new Map();let handler,reads=0;
 const sandbox={events:{on:(_event,fn)=>{handler=fn;}},e:{GENERATION_AFTER_COMMANDS:'prepare'},generationType:'normal',noticeAttempt:null,
  current:()=>({avatar:'A.png',chat:'chat'}),noticesEnabled:()=>false,enabled:()=>true,records,
  matchingOutlets:()=>new Set(),load:async avatar=>{reads++;records.set(avatar,{slots:[]});},virtualLore:{sync(){}}};
 vm.runInNewContext(source.slice(start,end),sandbox);
 await handler('normal',{},false);assert.equal(reads,1);
 await handler('normal',{},false);assert.equal(reads,1);
});
