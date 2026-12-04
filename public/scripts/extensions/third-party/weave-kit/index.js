import {newWorldInfoEntryTemplate,world_info_position} from '../../../world-info.js';
import {openEditor} from './editor.js';
import {unshallowCharacter} from '../../../../script.js';
import {promptManager} from '../../../openai.js';
const ctx=()=>SillyTavern.getContext();
const fields=['description','personality','scenario','mes_example','system_prompt','post_history_instructions'];
const outlets=['per','kink','NPC'];
const records=new Map(),pending=new Map();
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
  const content=(prompt.content||'').replace(/\{\{\/\/[\s\S]*?\}\}/g,'');
  for(const match of content.matchAll(/\{\{\s*outlet\s*::\s*([^{}]+?)\s*\}\}/gi)){
   if(outlets.includes(match[1]))matches.add(match[1]);
  }
 }
 return matches;
}
async function request(route,data,blob=false){const r=await fetch('/api/plugins/weave-kit/'+route,{method:'POST',headers:ctx().getRequestHeaders(),body:JSON.stringify(data)});if(!r.ok)throw Error(r.status===409?'저장 충돌 · 다른 기기에서 변경했습니다. 다시 불러오세요.':'저장 플러그인 요청 실패 ('+r.status+')');return blob?r.blob():r.json()}
async function load(avatar,original){if(pending.has(avatar))await pending.get(avatar);const state=await request('state',{avatar,original});if(state)records.set(avatar,state);else records.delete(avatar);return state}
function save(state){const snapshot=structuredClone(state);const previous=pending.get(state.avatar)||Promise.resolve();
 const task=previous.then(async()=>{const result=await request('save',{...snapshot,revision:state.revision});state.revision=result.revision});
 pending.set(state.avatar,task);task.finally(()=>{if(pending.get(state.avatar)===task)pending.delete(state.avatar)}).catch(()=>{});return task}
function active(matches=matchingOutlets()){const here=current();if(!here||!matches.size)return;const rec=records.get(here.avatar);return rec?.slots.find(s=>s.id===rec.bindings[here.chat])}
globalThis.weaveKitCardFields=(card)=>{if(current()?.card!==card)return;const s=active();return s&&Object.fromEntries(fields.map((k,i)=>[k,s.fields[i]]))};
const {eventSource:events,eventTypes:e}=ctx();
events.on(e.WORLDINFO_ENTRIES_LOADED,({characterLore})=>{const matches=matchingOutlets(),s=active(matches);if(!s)return;
 s.groups.forEach((g,i)=>{if(!matches.has(outlets[i])||!g.enabled||!g.text.trim())return;const world='weave-kit/'+s.id;
 if(characterLore.some(x=>x.world===world&&x.uid===i))return;
 characterLore.push({...structuredClone(newWorldInfoEntryTemplate),world,uid:i,position:world_info_position.outlet,outletName:outlets[i],constant:g.mode===0,key:g.keys.split(',').map(k=>k.trim()).filter(Boolean),content:g.text,order:100,disable:false})})});
let flushEditor=async()=>{};
events.on(e.GENERATION_AFTER_COMMANDS,async(type)=>{generationType=type||'normal';const h=current();if(!h||!matchingOutlets().size)return;await flushEditor();await load(h.avatar)});
events.on(e.CHAT_CHANGED,async()=>{session++;const close=closeEditor;closeEditor=null;if(close)await close();const h=current();if(enabled()&&h)await load(h.avatar)});
events.on(e.CHARACTER_RENAMED,async(before,after)=>{await flushEditor();await request('rename',{before,after});records.delete(before);records.delete(after)});
async function open(){
 const here=current();if(!here){toastr.info('캐릭터의 개인 채팅을 먼저 열어 주세요.');return}
 if(closeEditor)return;const ticket=++session;
 await unshallowCharacter(ctx().characterId);
 if(current()?.avatar!==here.avatar)return;
 here.card=current().card;
 const state=await load(here.avatar,fields.map(k=>here.card.data?.[k]??here.card[k]??''));
 const html=await (await fetch(new URL('editor.html',url))).text();if(ticket!==session||current()?.chat!==here.chat)return;
 const shell=document.createElement('dialog');shell.className='wk-window';shell.innerHTML=html;document.body.append(shell);
 const ui=openEditor(shell,{state,here,save,compatible:()=>matchingOutlets().size>0,library:()=>request('library',{}),backup:()=>request('backup',{},true),close:()=>shell.close()});flushEditor=ui.flush;
 let closing;function dispose(){if(!closing)closing=ui.flush().catch(err=>toastr.error(err.message)).finally(()=>{ui.dispose();shell.remove();if(closeEditor===dispose)closeEditor=null;if(flushEditor===ui.flush)flushEditor=async()=>{}});return closing}
 closeEditor=dispose;shell.addEventListener('close',dispose,{once:true});shell.showModal();
}
jQuery(()=>{const button=jQuery('<div class="list-group-item flex-container flexGap5 interactable" role="button" tabindex="0"><i class="fa-solid fa-basket-shopping"></i><span>Weave Kit</span></div>');
 const label=jQuery('<label class="checkbox_label"><input type="checkbox"> 위브키트 사용하기</label>');
 const checkbox=label.find('input').prop('checked',enabled());
 checkbox.on('change',async()=>{const c=ctx();c.extensionSettings.weaveKit={...c.extensionSettings.weaveKit,enabled:checkbox.prop('checked')};c.saveSettingsDebounced();button.toggle(enabled());if(!enabled()&&closeEditor)await closeEditor();else if(enabled()&&current())await load(current().avatar)});
 jQuery('#extensions_settings').append(label);button.toggle(enabled());
 button.on('click',()=>open().catch(e=>toastr.error(e.message)));button.on('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();button.trigger('click')}});jQuery('#extensionsMenu').append(button)});
