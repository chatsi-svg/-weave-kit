import {newWorldInfoEntryTemplate,world_info_position} from '../../../world-info.js';
import {openEditor} from './editor.js';
import {unshallowCharacter} from '../../../../script.js';
import {promptManager} from '../../../openai.js';
const ctx=()=>SillyTavern.getContext();
const fields=['description','personality','scenario','mes_example','system_prompt','post_history_instructions'];
const outlets=['per','kink','NPC'];
const records=new Map(),pending=new Map();
const reads=new Map(),parsedOutlets=new WeakMap();
const url=new URL('.',import.meta.url);
let session=0,closeEditor=null;
function current(){const c=ctx(),card=c.characters[c.characterId];return !c.groupId&&card&&c.chatId?{card,avatar:card.avatar,chat:c.chatId}:null}
function enabled(){return ctx().extensionSettings.weaveKit?.enabled===true}
let generationType='normal';
function matchingOutlets(){
 const matches=new Set();
 if(!enabled()||ctx().mainApi!=='openai'||!promptManager?.activeCharacter)return matches;
 for(const prompt of promptManager.getPromptsForCharacter(promptManager.activeCharacter,true)){
  if(!promptManager.shouldTrigger(prompt,generationType))continue;
  let parsed=parsedOutlets.get(prompt);
  if(!parsed||parsed.content!==prompt.content){
   const content=(prompt.content||'').replace(/\{\{\/\/[\s\S]*?\}\}/g,'');
   const names=Array.from(content.matchAll(/\{\{\s*outlet\s*::\s*([^{}]+?)\s*\}\}/gi),m=>m[1]).filter(n=>outlets.includes(n));
   parsed={content:prompt.content,names};parsedOutlets.set(prompt,parsed);
  }
  for(const name of parsed.names)matches.add(name);
 }
 return matches;
}
async function request(route,data,blob=false){const r=await fetch('/api/plugins/weave-kit/'+route,{method:'POST',headers:ctx().getRequestHeaders(),body:JSON.stringify(data)});if(!r.ok)throw Error(r.status===409?'저장 충돌 · 다른 기기에서 변경했습니다. 다시 불러오세요.':'저장 플러그인 요청 실패 ('+r.status+')');return blob?r.blob():r.json()}
async function load(avatar,original){
 const existing=reads.get(avatar);
 if(existing){const state=await existing;if(state||!original)return state}
 const task=(async()=>{if(pending.has(avatar))await pending.get(avatar);const state=await request('state',{avatar,original});records.set(avatar,state);return state})();
 reads.set(avatar,task);try{return await task}finally{if(reads.get(avatar)===task)reads.delete(avatar)}
}
function save(state){const snapshot=structuredClone(state);const previous=pending.get(state.avatar)||Promise.resolve();
 const task=previous.then(async()=>{const result=await request('save',{...snapshot,revision:state.revision});state.revision=result.revision});
 pending.set(state.avatar,task);task.finally(()=>{if(pending.get(state.avatar)===task)pending.delete(state.avatar)}).catch(()=>{});return task}
function active(matches){const here=current();if(!here||!enabled())return;const rec=records.get(here.avatar),id=rec?.bindings[here.chat];if(!id||!(matches??matchingOutlets()).size)return;return rec.slots.find(s=>s.id===id)}
function noticesEnabled(){return ctx().extensionSettings.weaveKit?.confirmToast===true}
let noticeAttempt=null,lastNotice=null,noticeTimer;
function clearNotice(){
 noticeAttempt=null;lastNotice=null;
 clearTimeout(noticeTimer);document.getElementById('wk-slot-notice')?.remove();
}
function setOption(key,value){
 const c=ctx();c.extensionSettings.weaveKit={...c.extensionSettings.weaveKit,[key]:value};
 clearNotice();c.saveSettingsDebounced();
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
 const notice=document.createElement('div');notice.id='wk-slot-notice';notice.setAttribute('role','status');
 notice.lang='ko';notice.textContent='캐릭터 시트를 적용했어요 · '+slot.title;
 form.append(notice);
 noticeTimer=setTimeout(()=>notice.remove(),5000);
});
events.on(e.GENERATION_STOPPED,()=>{noticeAttempt=null});
events.on(e.GENERATION_ENDED,()=>{noticeAttempt=null});
function slotEntries() {
 const matches=matchingOutlets(),slot=active(matches);
 if(!slot)return [];
 return slot.groups.flatMap((group,i)=>{
  const outletName=outlets[i];
  if(!matches.has(outletName)||!group.enabled||!group.text.trim())return [];
  return [{...structuredClone(newWorldInfoEntryTemplate),world:'weave-kit/'+slot.id,uid:i,
   comment:['성격','킨크','NPC'][i],position:world_info_position.outlet,outletName,
   constant:group.mode===0,key:group.keys.split(',').map(k=>k.trim()).filter(Boolean),
   content:group.text,order:100,disable:false}];
 });
}
// Archive Lore searches only the keyless green entries in this separate, read-only book.
globalThis.weaveKitArchiveSource=()=>{
 const entries=slotEntries().filter(entry=>!entry.constant&&!entry.key.length);
 if(!entries.length)return null;
 const name=entries[0].world+'/archive';
 return {name,data:{entries:Object.fromEntries(entries.map(entry=>[entry.uid,{...entry,world:name}]))}};
};
events.on(e.WORLDINFO_ENTRIES_LOADED,({characterLore})=>{
 for(const entry of slotEntries()){
  if(!characterLore.some(x=>x.world===entry.world&&x.uid===entry.uid))characterLore.push(entry);
 }
});
let flushEditor=async()=>{};
events.on(e.GENERATION_AFTER_COMMANDS,async(type,_options,dryRun)=>{generationType=type||'normal';const h=current();noticeAttempt=!dryRun&&noticesEnabled()&&enabled()&&h&&['normal','swipe','regenerate','continue'].includes(generationType)?{avatar:h.avatar,chat:h.chat}:null;if(h&&enabled()&&!records.has(h.avatar)&&matchingOutlets().size)await load(h.avatar)});
document.addEventListener('visibilitychange',()=>{const h=current();if(document.visibilityState==='visible'&&h&&enabled()&&!closeEditor)load(h.avatar).catch(err=>console.warn('[Weave Kit]',err.message))});
events.on(e.CHAT_CHANGED,async()=>{clearNotice();session++;const close=closeEditor;closeEditor=null;if(close)await close();const h=current();if(enabled()&&h)await load(h.avatar)});
events.on(e.CHARACTER_RENAMED,async(before,after)=>{await flushEditor();await request('rename',{before,after});records.delete(before);records.delete(after)});
async function open(){
 const here=current();if(!here){toastr.info('캐릭터의 개인 채팅을 먼저 열어 주세요.');return}
 if(closeEditor)return;const ticket=++session;
 await unshallowCharacter(ctx().characterId);
 if(current()?.avatar!==here.avatar)return;
 here.card=current().card;
 const raw=fields.map(k=>here.card.data?.[k]??here.card[k]??'');
 let state,storageError='';
 try{state=await load(here.avatar,raw)}catch(err){
  storageError=err.message;state={original:raw,slots:[],bindings:{}};
 }
 const html=await (await fetch(new URL('editor.html',url))).text();if(ticket!==session||current()?.chat!==here.chat)return;
 const shell=document.createElement('dialog');shell.className='wk-window';shell.innerHTML=html;document.body.append(shell);
 const ui=openEditor(shell,{state,here,save,cardFields:raw,storageError,enabled,setEnabled:value=>setOption('enabled',value),noticesEnabled,setNotices:value=>setOption('confirmToast',value),compatible:()=>matchingOutlets().size>0,library:()=>request('library',{}),backup:()=>request('backup',{},true),close:()=>shell.close()});flushEditor=ui.flush;
 let closing;function dispose(){if(!closing)closing=ui.flush().catch(err=>toastr.error(err.message)).finally(()=>{ui.dispose();shell.remove();if(closeEditor===dispose)closeEditor=null;if(flushEditor===ui.flush)flushEditor=async()=>{}});return closing}
 closeEditor=dispose;shell.addEventListener('close',dispose,{once:true});shell.showModal();
}
jQuery(()=>{const menu=document.getElementById('extensionsMenu');
 if(!menu||document.getElementById('weave-kit-launcher'))return;
 const button=jQuery('<div id="weave-kit-launcher" class="list-group-item flex-container flexGap5 interactable" role="button" tabindex="0"><i class="fa-solid fa-basket-shopping" aria-hidden="true"></i><span>캐시트열기</span></div>');
 button.on('click',()=>open().catch(e=>toastr.error(e.message)));button.on('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();button.trigger('click')}});const launcher=button[0];
 menu.append(launcher);
 // Late-loading extensions also append their commands to this menu.
 new MutationObserver(()=>{
  if(launcher.parentElement===menu && menu.lastElementChild!==launcher)menu.append(launcher);
 }).observe(menu,{childList:true});
});
