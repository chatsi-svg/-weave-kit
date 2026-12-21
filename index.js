import {newWorldInfoEntryTemplate,world_info_position,selected_world_info,METADATA_KEY,world_names,worldInfoCache} from '../../../world-info.js';
import {createVirtualLore} from './virtual-lore.js';
import {openEditor,makeIcon} from './editor.js';
import {unshallowCharacter} from '../../../../script.js';
import {promptManager} from '../../../openai.js';
const ctx=()=>SillyTavern.getContext();
const fields=['description','personality','scenario','mes_example','system_prompt','post_history_instructions'];
const outlets=['per','kink','NPC'];
function groupCategory(g,i){return i<3?i:g.category}
function groupLabel(groups,i){const category=groupCategory(groups[i],i),n=groups.slice(0,i+1).filter((g,j)=>groupCategory(g,j)===category).length;return ['성격','킨크','NPC'][category]+' '+n}
const records=new Map(),pending=new Map();
const reads=new Map(),parsedOutlets=new WeakMap();
const url=new URL('.',import.meta.url);
let session=0,closeEditor=null;
function current(){const c=ctx(),card=c.characters[c.characterId];return !c.groupId&&card&&c.chatId?{card,avatar:card.avatar,chat:c.chatId}:null}
function enabled(){return ctx().extensionSettings.weaveKit?.enabled===true}
let generationType='normal';
function outletNames(content){
 const text=(typeof content==='string'?content:'').replace(/\{\{\/\/[\s\S]*?\}\}/g,'');
 return Array.from(text.matchAll(/\{\{\s*outlet\s*::\s*([^{}]+?)\s*\}\}/gi),m=>m[1]).filter(n=>outlets.includes(n));
}
function matchingOutlets(type=generationType){
 const matches=new Set();
 if(!enabled()||ctx().mainApi!=='openai')return matches;
 const prompts=promptManager?.activeCharacter?promptManager.getPromptsForCharacter(promptManager.activeCharacter,true):[];
 for(const prompt of prompts){
  if(!promptManager.shouldTrigger(prompt,type))continue;
  let parsed=parsedOutlets.get(prompt);
  if(!parsed||parsed.content!==prompt.content){
   const names=outletNames(prompt.content);
   parsed={content:prompt.content,names};parsedOutlets.set(prompt,parsed);
  }
  for(const name of parsed.names)matches.add(name);
 }
 // Standard extension prompts are registered before the native World Info scan.
 // Read them without expanding macros or changing the owning extension.
 for(const prompt of Object.values(ctx().extensionPrompts||{})){
  if(!prompt||prompt.position===-1)continue;
  for(const name of outletNames(prompt.value))matches.add(name);
 }
 return matches;
}
async function patchRequest(route,method='GET'){
 const r=await fetch('/api/plugins/weave-kit/'+route,{method,headers:method==='GET'?{}:ctx().getRequestHeaders()});
 if(r.status===403)throw Error('관리자 계정에서만 사용할 수 있어요.');
 if(r.status===404)throw Error('서버 플러그인이 없거나 구버전이에요. 플러그인 설치 후 서버를 재시작해 주세요.');
 const body=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(body.error||'요청 실패 ('+r.status+')');
 return body;
}
async function request(route,data,blob=false){const r=await fetch('/api/plugins/weave-kit/'+route,{method:'POST',headers:ctx().getRequestHeaders(),body:JSON.stringify(data)});if(!r.ok)throw Error(r.status===409?'저장 충돌 · 다른 기기에서 변경했습니다. 다시 불러오세요.':'저장 플러그인 요청 실패 ('+r.status+')');return blob?r.blob():r.json()}
async function load(avatar,original){
 const existing=reads.get(avatar);
 if(existing){const state=await existing;if(state||!original)return state}
 const task=(async()=>{if(pending.has(avatar))await pending.get(avatar);const card=ctx().characters.find(card=>card.avatar===avatar);const state=await request('state',{avatar,original,name:card?.name});records.set(avatar,state);virtualLore.sync();return state})();
 reads.set(avatar,task);try{return await task}finally{if(reads.get(avatar)===task)reads.delete(avatar)}
}
function save(state){virtualLore.sync();const snapshot=structuredClone(state);const previous=pending.get(state.avatar)||Promise.resolve();
 const task=previous.then(async()=>{const result=await request('save',{...snapshot,revision:state.revision});state.revision=result.revision});
 pending.set(state.avatar,task);task.finally(()=>{if(pending.get(state.avatar)===task)pending.delete(state.avatar)}).catch(()=>{});return task}
function active(matches){const here=current();if(!here||!enabled())return;const rec=records.get(here.avatar),id=rec?.bindings[here.chat];if(!id||!(matches??matchingOutlets()).size)return;return rec.slots.find(s=>s.id===id)}
globalThis.weaveKitReaderSource=async card=>{
 const here=current(),matches=matchingOutlets('normal');
 if(!here||here.card!==card||!matches.size)return;
 if(!records.has(here.avatar))await load(here.avatar);
 if(current()?.chat!==here.chat||current()?.card!==card)throw Error('채팅이 변경됐어요. 다시 불러오세요.');
 const slot=active(matches);if(!slot)return;
 const titles=['DESCRIPTION','PERSONALITY','SCENARIO','EXAMPLE DIALOGUE','SYSTEM PROMPT','POST-HISTORY INSTRUCTIONS'];
 const sheet=slot.fields.flatMap((value,i)=>value.trim()?[titles[i]+':\n'+value]:[]).join('\n\n');
 const entries=Object.fromEntries(slot.groups.flatMap((g,i)=>g.enabled&&g.text.trim()
  ?[[g.uid??i,{uid:g.uid??i,comment:groupLabel(slot.groups,i),content:g.text,disable:false}]]:[]));
 const book=virtualLore.book()||'위브키트/'+slot.id;
 const c=ctx(),books=[...selected_world_info,c.chatMetadata?.[METADATA_KEY],c.powerUserSettings?.persona_description_lorebook];
 if(Object.keys(entries).length)books.push(book);
 const nativeEntries=slotEntries();
 return {sheet,books:books.filter(Boolean),book,entries:virtualLore.book()?Object.fromEntries(nativeEntries.map(entry=>[entry.uid,entry])):entries};
};
function noticesEnabled(){return ctx().extensionSettings.weaveKit?.confirmToast===true}
let noticeAttempt=null,lastNotice=null;
function showNotice(message,error=false){
 const form=document.getElementById('form_sheld');if(!form)return;
 const id=error?'wk-error-notice':'wk-slot-notice';
 document.getElementById(id)?.dismiss?.();
 const notice=document.createElement('button');
 notice.type='button';notice.className='wk-bottom-toast';notice.id=id;notice.lang='ko';
 notice.title='눌러서 닫기';
 const label=document.createElement('span');
 label.setAttribute('role',error?'alert':'status');label.textContent=String(message);notice.append(label);
 let timer,modal;
 const viewport=window.visualViewport;
 function position(){
  const r=(document.getElementById('send_form')||form).getBoundingClientRect();
  const other=error?null:document.getElementById('wk-error-notice');
  notice.style.maxWidth=Math.max(1,r.width-16)+'px';
  notice.style.left=(r.left+r.width/2)+'px';
  const bottom=Math.min(r.top,viewport?viewport.offsetTop+viewport.height:innerHeight)-6;
  notice.style.top=Math.max(viewport?.offsetTop||0,bottom-notice.offsetHeight-(other?other.offsetHeight+4:0))+'px';
 }
 function mount(){
  modal?.removeEventListener('close',mount);
  modal=Array.from(document.querySelectorAll('dialog:modal')).at(-1);
  (modal||form).append(notice);
  notice.showPopover?.();position();
  modal?.addEventListener('close',mount,{once:true});
 }
 if(typeof notice.showPopover==='function')notice.popover='manual';
 notice.reposition=position;
 mount();
 const observer=new ResizeObserver(()=>{
  position();if(error)document.getElementById('wk-slot-notice')?.reposition?.();
 });
 observer.observe(notice);observer.observe(form);
 window.addEventListener('scroll',position,true);viewport?.addEventListener('resize',position);
 notice.dismiss=()=>{
  clearTimeout(timer);observer.disconnect();window.removeEventListener('scroll',position,true);
  viewport?.removeEventListener('resize',position);modal?.removeEventListener('close',mount);notice.remove();
  if(error)document.getElementById('wk-slot-notice')?.reposition?.();
 };
 notice.onclick=notice.dismiss;
 if(!error)timer=setTimeout(notice.dismiss,5000);
}
function showError(reason,context='위브키트'){
 const raw=String(reason?.message||reason||'');
 const message=/[가-힣]/.test(raw)?raw:/fetch|network|connection/i.test(raw)?'서버에 연결하지 못했어요.':'작업을 완료하지 못했어요.';
 showNotice(context+' 오류 · '+message+(raw&&message!==raw?' ('+raw+')':''),true);
}
function clearNotice(){
 noticeAttempt=null;lastNotice=null;
 document.getElementById('wk-slot-notice')?.dismiss?.();
}
globalThis.weaveKitArchiveError=reason=>showError(reason,'아카이브 로어');
globalThis.weaveKitWorldFileWarning=(file,action)=>{
 if(!enabled())return false;
 const name=typeof file==='string'?file.trim():'';
 showNotice('월드 인포 · '+action+' 오류: '+(name?'‘'+name+'’ 로어북을 열 수 없어요.':'요청한 로어북 파일명이 비어 있어요.'),true);
 return true;
};
function setOption(key,value){
 const c=ctx();c.extensionSettings.weaveKit={...c.extensionSettings.weaveKit,[key]:value};
 clearNotice();c.saveSettingsDebounced();
 virtualLore.sync();
}
globalThis.weaveKitCardFields=(card)=>{
 const h=current();if(h?.card!==card)return;
 const slot=active();if(!slot)return;
 if(noticeAttempt&&noticeAttempt.chat===h.chat&&noticeAttempt.avatar===h.avatar)noticeAttempt.slot=slot;
 return Object.fromEntries(fields.map((key,i)=>[key,slot.fields[i]]));
};
const {eventSource:events,eventTypes:e}=ctx();
events.on(e.GENERATE_AFTER_DATA,(_data,dryRun)=>{
 if(dryRun||!noticeAttempt)return;
 const attempt=noticeAttempt;noticeAttempt=null;
 const here=current(),slot=attempt.slot;
 if(!slot||here?.avatar!==attempt.avatar||here.chat!==attempt.chat||!noticesEnabled()||active()?.id!==slot.id){
  lastNotice=null;return;
 }
 if(lastNotice===slot.id)return;
 const form=document.getElementById('form_sheld');if(!form)return;
 clearNotice();lastNotice=slot.id;
 showNotice('캐릭터 시트를 적용했어요 · '+slot.title);
});
events.on(e.GENERATION_STOPPED,()=>{noticeAttempt=null});
events.on(e.GENERATION_ENDED,()=>{noticeAttempt=null});
function slotEntries() {
 const matches=matchingOutlets(),slot=active(matches);
 if(!slot)return [];
 return slot.groups.flatMap((group,i)=>{
  const outletName=outlets[groupCategory(group,i)];
  if(!matches.has(outletName)||!group.enabled||!group.text.trim())return [];
  const name=records.get(current()?.avatar)?.lorebookName;
  return [{...structuredClone(newWorldInfoEntryTemplate),world:name||'weave-kit/'+slot.id+(group.mode===0?'/archive':''),uid:group.uid??i,
   comment:groupLabel(slot.groups,i),position:world_info_position.outlet,outletName,
   constant:group.mode===0,key:group.keys.split(',').map(k=>k.trim()).filter(Boolean),
   content:group.text,order:100,disable:false}];
 });
}
const virtualLore=createVirtualLore({
 names:()=>world_names,cache:worldInfoCache,origin:location.origin,fetch:window.fetch.bind(window),
 source:()=>{
  const here=current(),slot=active();if(!here||!slot)return;
  const record=records.get(here.avatar);if(!record?.lorebookName)return;
  return {name:record.lorebookName,avatar:here.avatar,metadata:record.loreMetadata,
   entries:Object.fromEntries(slotEntries().map(entry=>[entry.uid,entry]))};
 },
 persist:async(avatar,metadata)=>{await request('lore-settings',{avatar,metadata});const record=records.get(avatar);if(record)record.loreMetadata=metadata;},
});
window.fetch=virtualLore.fetch;
new MutationObserver(()=>virtualLore.hideNativeOptions(document)).observe(document.body,{childList:true,subtree:true});
globalThis.weaveKitTimedEntries=file=>{
 if(virtualLore.isVirtual(file))return slotEntries();
 if(typeof file!=='string'||!file.startsWith('weave-kit/'))return;
 const slot=active();if(!slot)return;
 const base='weave-kit/'+slot.id;
 if(file!==base&&file!==base+'/archive')return;
 return slotEntries().filter(entry=>file===base||entry.constant||!entry.key.length);
};
// Older Archive adapters accept only keyless search records.
globalThis.weaveKitArchiveSource=(version=1)=>{
 const entries=slotEntries().filter(entry=>entry.constant?version>=2:!entry.key.length);
 if(!entries.length)return null;
 const name=virtualLore.book()||entries[0].world.replace(/\/archive$/,'')+'/archive';
 return {name,data:{entries:Object.fromEntries(entries.map(entry=>[entry.uid,{...entry,key:[],world:name}]))}};
};
const injectSlotEntries=lists=>{
 virtualLore.sync();
 for(const entry of slotEntries()){
  const present=Object.values(lists).some(list=>Array.isArray(list)&&list.some(x=>x.world===entry.world&&x.uid===entry.uid));
  if(!present)lists.characterLore.push(entry);
 }
};
// Budgeting and candidate selectors must see slot lore in their initial snapshot.
if(typeof events.makeFirst==='function')events.makeFirst(e.WORLDINFO_ENTRIES_LOADED,injectSlotEntries);
else events.on(e.WORLDINFO_ENTRIES_LOADED,injectSlotEntries);
let flushEditor=async()=>{};
events.on(e.GENERATION_AFTER_COMMANDS,async(type,_options,dryRun)=>{generationType=type||'normal';const h=current();noticeAttempt=!dryRun&&noticesEnabled()&&enabled()&&h&&['normal','swipe','regenerate','continue'].includes(generationType)?{avatar:h.avatar,chat:h.chat}:null;if(h&&enabled()&&!records.has(h.avatar))await load(h.avatar);virtualLore.sync()});
document.addEventListener('visibilitychange',()=>{const h=current();if(document.visibilityState==='visible'&&h&&enabled()&&!closeEditor)load(h.avatar).catch(err=>console.warn('[Weave Kit]',err.message))});
events.on(e.CHAT_CHANGED,async()=>{clearNotice();session++;virtualLore.sync();const close=closeEditor;closeEditor=null;if(close)await close();const h=current();if(enabled()&&h)await load(h.avatar);virtualLore.sync()});
events.on(e.CHARACTER_RENAMED,async(before,after)=>{await flushEditor();await request('rename',{before,after});records.delete(before);records.delete(after)});
async function open(){
 const here=current();if(!here){showNotice('캐릭터의 개인 채팅을 먼저 열어 주세요.');return}
 if(closeEditor)return;const ticket=++session;
 await unshallowCharacter(ctx().characterId);
 if(current()?.avatar!==here.avatar)return;
 here.card=current().card;
 const raw=fields.map(k=>here.card.data?.[k]??here.card[k]??'');
 let state,storageError='';
 try{state=await load(here.avatar,raw)}catch(err){
  storageError=err.message;state={original:raw,slots:[],bindings:{}};
 }
 let entrySupport=false;try{const r=await fetch('/api/plugins/weave-kit/restart/status');if(r.ok)entrySupport=(await r.json()).features?.includes('multi-entries')===true}catch{}
 const html=await (await fetch(new URL('editor.html',url))).text();if(ticket!==session||current()?.chat!==here.chat)return;
 const shell=document.createElement('dialog');shell.className='wk-window';shell.innerHTML=html;document.body.append(shell);
 const ui=openEditor(shell,{state,here,entrySupport,save,showNotice,showError,cardFields:raw,storageError,enabled,setEnabled:value=>setOption('enabled',value),noticesEnabled,setNotices:value=>setOption('confirmToast',value),compatible:()=>matchingOutlets().size>0,library:()=>request('library',{}),backup:()=>request('backup',{},true),pluginStatus:()=>patchRequest('restart/status','GET'),pluginUpdate:()=>patchRequest('update','POST'),pluginRestart:()=>patchRequest('restart','POST'),patchStatus:()=>patchRequest('patch/status','GET'),patchRemove:()=>patchRequest('patch/remove','POST'),patchApply:()=>patchRequest('patch/apply','POST'),close:()=>shell.close()});flushEditor=ui.flush;
 if(storageError)showError(storageError);
 let closing;function dispose(){if(!closing)closing=ui.flush().catch(err=>showError(err.message)).finally(()=>{ui.dispose();shell.remove();if(closeEditor===dispose)closeEditor=null;if(flushEditor===ui.flush)flushEditor=async()=>{}});return closing}
 closeEditor=dispose;shell.addEventListener('close',dispose,{once:true});shell.showModal();
}
jQuery(()=>{const menu=document.getElementById('extensionsMenu');
 const here=current();if(here&&enabled())load(here.avatar).catch(err=>showError(err.message));
 if(!menu||document.getElementById('weave-kit-launcher'))return;
 const button=jQuery('<div id="weave-kit-launcher" class="list-group-item flex-container flexGap5 interactable" role="button" tabindex="0"><span>캐시트열기</span></div>');
 button.prepend(makeIcon('basket'));
 button.on('click',()=>open().catch(e=>showError(e.message)));button.on('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();button.trigger('click')}});const launcher=button[0];
 menu.append(launcher);
 // Late-loading extensions also append their commands to this menu.
 new MutationObserver(()=>{
  if(launcher.parentElement===menu && menu.lastElementChild!==launcher)menu.append(launcher);
 }).observe(menu,{childList:true});
});
