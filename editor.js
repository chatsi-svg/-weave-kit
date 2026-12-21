const iconPaths={
 plus:'M12 5v14M5 12h14',
 pencil:'m15 5 4 4M4 20l4-1 13-13-4-4L4 15z',
 copy:'M9 9h12v12H9zM15 6V3H3v12h3',
 'trash-2':'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 languages:'M2 5h12M8 2v3m3 0c-1 5-4 9-9 12m2-9c2 3 4 5 7 7m2 6 4-12 5 12m-8-3h7',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
 'sliders-horizontal':'M3 6h3m5 0h10M6 3h5v6H6zM3 17h10m5 0h3m-8-3h5v6h-5z',
 import:'M14 2H5v7m0 8v5h15V8l-6-6v6h6M2 13h11m-4-4 4 4-4 4',
 expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 basket:'M3 10h18l-2 10H5zM7 10l4-7m6 7-4-7m-4 11v3m6-3v3',
 settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-1.5a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
 spinner:'M21 12a9 9 0 1 1-9-9',
};
export function makeIcon(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('class','wk-icon wk-icon-'+name);svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
 path.setAttribute('d',iconPaths[name]);svg.append(path);return svg;
}

export function openEditor(container,api){const root=container.querySelector('#wk'),q=s=>root.querySelector(s),el=t=>document.createElement(t);
const names=['Description','Personality','Scenario','Example Dialogue','Character System Prompt','Post-History Instructions'];
const {state,here}=api;const original=state.original;root.querySelector('.toolbar strong').textContent=here.card.name;
const categories=['성격','킨크','NPC'];let activeCategory=null;const entryHeights=new WeakMap();
function category(g,i){return i<3?i:g.category}
function label(groups,i){return categories[category(groups[i],i)]+' '+groups.slice(0,i+1).filter((g,j)=>category(g,j)===category(groups[i],i)).length}
function addEntry(c){const s=slots[index];if(!s||!api.entrySupport)return;if(s.groups.length>=300){api.showError('슬롯당 최대 300개까지 추가할 수 있어요.');return}const next=Math.max(s.nextGroupUid||3,Math.max(2,...s.groups.map((g,i)=>g.uid??i))+1);s.nextGroupUid=next+1;s.groups.push({enabled:true,mode:0,text:'',keys:'',category:c,uid:next});opened[s.groups.length-1]=true;activeCategory=c;render();saved()}
function fresh(title){return {id:uid(),title,fields:[...original],groups:categories.map(()=>({enabled:true,mode:0,text:'',keys:''}))}}
const uid=()=>globalThis.crypto?.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
let slots=state.slots,index=slots.findIndex(s=>s.id===state.bindings[here.chat]),field=0,opened=[true,false,false],timer,dirty=false,serial=0,inFlight=Promise.resolve();
async function flush(){clearTimeout(timer);if(!dirty)return inFlight;dirty=false;const n=serial;const p=api.save(state);inFlight=p;try{await p;if(n===serial)q('#saved').textContent='저장됨'}catch(e){dirty=true;q('#saved').textContent=e.message;throw e}}
function saved(){if(slots[index])state.bindings[here.chat]=slots[index].id;else delete state.bindings[here.chat];dirty=true;serial++;q('#saved').textContent='저장 중…';clearTimeout(timer);timer=setTimeout(()=>flush().catch(e=>api.showError(e.message)),350)}
const translate=q('#translate');
let translationOn=false,translationRevision=0,cardTranslation=null,translationLoading=false,translationProgress='';
const translatedCache=new Map(),groupTranslations=new WeakMap();
function syncTranslationButton(){
 for(const note of root.querySelectorAll('.wk-translation-note'))note.hidden=!translationOn;
 for(const button of [translate,q('#mobile-translate')]){
  button.title=button.ariaLabel=translationLoading?'번역 중 · 취소하려면 누르세요':translationOn?'원문 보기':'한국어 번역 보기';
  button.dataset.translationState=translationLoading?'loading':translationOn?'active':'idle';
  button.setAttribute('aria-busy',String(translationLoading));
  button.replaceChildren(makeIcon(translationLoading?'spinner':'languages'));
  if(translationOn){
   const label=el('span');label.className='wk-translation-label';
   label.textContent=translationLoading?'번역 중'+(translationProgress?' '+translationProgress:''):'번역 ON';button.append(label);
  }
  button.setAttribute('aria-pressed',String(translationOn));
  button.disabled=!slots[index]||(!translationOn&&!([slots[index].fields[field],...slots[index].groups.map(g=>g.text)].some(Boolean)));
 }
}
async function translateText(source){
 if(!source)return '';
 if(!translatedCache.has(source)){
  const task=(async()=>{
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);
   try{
    const r=await fetch('/api/translate/google',{method:'POST',headers:SillyTavern.getContext().getRequestHeaders(),body:JSON.stringify({text:source,lang:'ko'}),signal:controller.signal});
    if(!r.ok)throw Error('구글 번역 요청 실패 (HTTP '+r.status+')');
    const result=await r.text();
    if(!result.trim())throw Error('구글 번역 응답이 비어 있습니다.');
    return result;
   }finally{clearTimeout(timeout)}
  })();
  translatedCache.set(source,task);
  task.catch(()=>{if(translatedCache.get(source)===task)translatedCache.delete(source)});
 }
 return translatedCache.get(source);
}
// Preserve a reversible mapping between displayed translated sentences and original text.
function sentenceUnits(source){
 const normalized=normalizeLines(source),units=[];
 const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('en',{granularity:'sentence'}):null;
 let offset=0;
 for(const line of normalized.split('\n')){
  const pieces=segmenter?Array.from(segmenter.segment(line),x=>x.segment):[line];
  for(const piece of pieces){if(piece)units.push({text:piece,start:offset,end:offset+piece.length});offset+=piece.length}
  if(offset<normalized.length){units.push({text:'\n',start:offset,end:offset+1});offset++}
 }
 return units;
}
async function mappedTranslation(source,onProgress,active){
 const units=sentenceUnits(source),parts=units.map(u=>u.text);
 // Translate many complete sentences in one request using stable separators.
 // If the provider changes the separators, fall back to individual sentences.
 const work=units.map((unit,i)=>({unit,i})).filter(({unit})=>unit.text.trim());
 let done=0;
 onProgress(done,work.length);
 for(let start=0;start<work.length;){
  if(!active())throw Error('번역 취소');
  const batch=[];let size=0;
  while(start<work.length&&batch.length<24){
   const item=work[start],n=item.unit.text.length+40;
   if(batch.length&&size+n>3000)break;
   batch.push(item);size+=n;start++;
  }
  const marker='ZXQWVK'+start+'N';
  const separator=i=>marker+i+'QXZ';
  const bodies=batch.map(x=>x.unit.text.trim());
  let values;
  if(batch.length>1){
   const combined=bodies.map((body,i)=>separator(i)+' '+body).join('\n');
   const translated=await translateText(combined);
   const matches=Array.from(translated.matchAll(new RegExp(marker+'(\\d+)QXZ','g')));
   if(matches.length===batch.length&&matches.every((match,i)=>Number(match[1])===i)){
    values=matches.map((match,i)=>translated.slice(match.index+match[0].length,matches[i+1]?.index??translated.length).trim());
    if(values.some(v=>!v))values=undefined;
   }
  }
  if(!values){
   values=[];
   for(let i=0;i<bodies.length;i+=4){
    if(!active())throw Error('번역 취소');
    values.push(...await Promise.all(bodies.slice(i,i+4).map(translateText)));
   }
  }
  if(!active())throw Error('번역 취소');
  batch.forEach(({unit,i},j)=>{
   const text=unit.text,body=text.trim(),at=text.indexOf(body);
   parts[i]=text.slice(0,at)+String(values[j]).trim()+text.slice(at+body.length);
  });
  done+=batch.length;onProgress(done,work.length);
 }
 let offset=0;
 const map=units.map((unit,i)=>{const text=normalizeLines(parts[i]),start=offset;offset+=text.length;return {...unit,displayStart:start,displayEnd:offset}});
 return {original:source,display:parts.map(normalizeLines).join(''),map};
}
function mapSelection(mapping,start,end){
 const selected=mapping.map.filter(unit=>unit.text.trim()&&unit.displayStart<end&&unit.displayEnd>start);
 if(!selected.length)return null;
 return {start:selected[0].start,end:selected[selected.length-1].end,displayStart:selected[0].displayStart,displayEnd:selected[selected.length-1].displayEnd};
}
async function refreshTranslation(){
 const revision=++translationRevision,slot=slots[index],key=field;cardTranslation=null;translationLoading=!!(translationOn&&slot);translationProgress='';
 syncTranslationButton();
 if(!translationOn||!slot)return;
 const items=[{area:q('#sheet'),source:slot.fields[key],current:()=>slot.fields[key],card:true},...Array.from(root.querySelectorAll('textarea[data-wk-group]')).map(area=>{
  const group=slot.groups[Number(area.dataset.wkGroup)];
  return {area,source:group.text,current:()=>group.text};
 })];
 const active=()=>translationOn&&revision===translationRevision&&root.isConnected&&slots[index]===slot&&field===key;
 for(const {area} of items)area.readOnly=false;
 const results=await Promise.allSettled(items.map(async({area,source,current,card})=>{
  if(card){
   const mapping=await mappedTranslation(source,(done,total)=>{if(active()){translationProgress=total?done+'/'+total:'';syncTranslationButton()}},active);
   if(active()&&area.isConnected&&current()===source){cardTranslation=mapping;area.value=mapping.display}
  }else{
   const mapping=await mappedTranslation(source,()=>{},active);
   if(active()&&area.isConnected&&current()===source){groupTranslations.set(area,mapping);area.value=mapping.display}
  }
 }));
 if(!active())return;
 translationLoading=false;translationProgress='';
 if(results.some(r=>r.status==='rejected')){
  const failed=results.find(r=>r.status==='rejected');
  translationOn=false;render();
  api.showError('번역 실패: '+(failed.reason?.name==='AbortError'?'요청 시간 초과':failed.reason?.message||'구글 번역 응답 오류'));
  return;
 }
 syncTranslationButton();
}
translate.onclick=()=>{
 if(!slots[index])return;
 translationOn=!translationOn;
 render();
};
function btn(host,label,title,action,cls=''){const b=el('button');b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.className=cls;b.onclick=action;host.append(b);return b}
function modal(title,node,commit){const d=q('dialog');d.querySelector('h3').textContent=title;q('#detail').replaceChildren(node);d.returnValue='';d.onclose=()=>{if(d.returnValue==='ok'&&commit){commit();render();saved()}};d.showModal()}
function openPatchSettings(){
 const d=q('dialog'),cancel=d.querySelector('button[value=cancel]'),ok=d.querySelector('button[value=ok]');
 const box=el('div');box.className='wk-patch-panel';
 const status=el('p');status.className='wk-patch-status';status.textContent='본체 패치 상태를 확인하는 중…';
 const message=el('p');message.className='wk-patch-message';message.hidden=true;
 const pluginCard=el('div');pluginCard.className='wk-patch-card';
 const pluginRow=el('div');pluginRow.className='wk-patch-actions';
 const updateBtn=el('button');updateBtn.type='button';updateBtn.textContent='서버 플러그인 업데이트';updateBtn.disabled=true;
 const restartBtn=el('button');restartBtn.type='button';restartBtn.textContent='서버 재시작';restartBtn.hidden=true;
 const pluginDesc=el('small');pluginDesc.textContent='위브키트 서버 플러그인을 최신 버전으로 받습니다. 업데이트 후 서버 재시작이 필요합니다.';
 pluginRow.append(updateBtn,restartBtn);pluginCard.append(pluginRow,pluginDesc);box.append(pluginCard);
 function showMsg(text,tone='ok'){message.textContent=text;message.dataset.tone=tone;message.hidden=false}
 function card(label,desc,run){
  const wrap=el('div');wrap.className='wk-patch-card';
  const b=el('button');b.type='button';b.textContent=label;b.disabled=true;
  const p=el('small');p.textContent=desc;
  b.onclick=async()=>{
   setBusy(true);message.hidden=true;
   try{const next=await run();syncPatch(next);showMsg(next.patched?'본체 패치를 복구했습니다. 브라우저를 새로고침해 주세요.':'본체 패치를 임시 해제했습니다. 이제 실리태번을 업데이트할 수 있어요.')}
   catch(err){showMsg(err.message,'error')}
   finally{setBusy(false)}
  };
  wrap.append(b,p);box.append(wrap);return b;
 }
 const removeBtn=card('업데이트 준비 (패치 임시 해제)','실리태번 본체 업데이트(git pull) 전에 누르세요. 본체 파일의 위브키트 패치만 잠시 제거하며 저장된 슬롯·캐시트 데이터는 지워지지 않습니다.',()=>api.patchRemove());
 const applyBtn=card('본체 패치 복구 (다시 적용)','실리태번 업데이트를 마친 뒤 누르세요. 본체 파일에 위브키트 연동을 다시 적용합니다. 복구 후 브라우저를 새로고침해 주세요.',()=>api.patchApply());
 box.prepend(status);box.append(message);
 let busy=false,lastPatch=null,lastPlugin=null;
 function syncPlugin(p){
  lastPlugin=p;
  if(!p){updateBtn.disabled=true;restartBtn.hidden=true;return}
  const needRestart=Boolean(p.runningDigest&&p.installedDigest&&p.runningDigest!==p.installedDigest);
  updateBtn.disabled=busy||needRestart;
  restartBtn.hidden=!needRestart;
  restartBtn.disabled=busy||!p.canRestart;
  if(needRestart&&!p.canRestart)pluginDesc.textContent='플러그인 업데이트가 반영되려면 서버를 직접 재시작해 주세요.';
  else if(needRestart)pluginDesc.textContent='새 플러그인이 적용 대기 중입니다. 서버 재시작을 누르면 바로 반영됩니다.';
  else pluginDesc.textContent='위브키트 서버 플러그인을 최신 버전으로 받습니다. 업데이트 후 서버 재시작이 필요합니다.';
 }
 function syncPatch(s){
  lastPatch=s;
  if(!s){status.textContent='본체 패치 상태를 확인하는 중…';removeBtn.disabled=applyBtn.disabled=true;return}
  status.textContent=s.fullyPatched?'현재 상태: 본체 패치 적용됨 (정상 동작)':s.patched?'현재 상태: 본체 패치 일부만 적용됨':'현재 상태: 패치 해제됨 (실리태번 업데이트 가능)';
  removeBtn.disabled=busy||!s.patched;
  applyBtn.disabled=busy||s.fullyPatched;
 }
 function setBusy(v){busy=v;syncPatch(lastPatch);syncPlugin(lastPlugin)}
 updateBtn.onclick=async()=>{
  setBusy(true);message.hidden=true;
  try{
   const res=await api.pluginUpdate();
   const latest=await api.pluginStatus().catch(()=>lastPlugin);
   syncPlugin(latest);
   if(res.status==='current')showMsg('서버 플러그인이 이미 최신 버전입니다.');
   else showMsg(latest?.canRestart?'서버 플러그인을 업데이트했습니다. [서버 재시작]을 눌러 반영해 주세요.':'서버 플러그인을 업데이트했습니다. 서버를 직접 재시작해 주세요.');
  }catch(err){showMsg(err.message,'error')}
  finally{setBusy(false)}
 };
 restartBtn.onclick=async()=>{
  setBusy(true);message.hidden=true;
  try{
   const res=await api.pluginRestart();
   showMsg(res.status==='restarting'?'서버를 재시작하는 중입니다. 잠시 후 페이지를 새로고침해 주세요.':'서버가 이미 최신 플러그인으로 실행 중입니다.');
  }catch(err){showMsg(err.message,'error')}
  finally{setBusy(false)}
 };
 cancel.hidden=true;ok.textContent='닫기';
 d.querySelector('h3').textContent='위브키트 설정 · 패치 관리';
 q('#detail').replaceChildren(box);d.returnValue='';
 d.onclose=()=>{cancel.hidden=false;ok.textContent='확인'};
 d.showModal();
 api.pluginStatus().then(syncPlugin).catch(()=>{updateBtn.disabled=false});
 api.patchStatus().then(syncPatch).catch(err=>{status.textContent='패치 상태를 불러오지 못했습니다.';showMsg(err.message,'error')});
}
function manage(a){if(a==='새 슬롯'){
 let n=slots.length+1;while(slots.some(s=>s.title==='슬롯 '+n))n++;
 slots.push(fresh('슬롯 '+n));index=slots.length-1;render();saved();flush().catch(e=>api.showError(e.message));return
}const s=slots[index],input=el('input');if(['새 슬롯','이름 변경','복제'].includes(a)){input.value=a==='새 슬롯'?'새 슬롯':s.title+(a==='복제'?' 복사본':'');input.setAttribute('aria-label','슬롯 이름');modal(a,input,()=>{const title=input.value.trim();if(!title)return;if(a==='이름 변경')s.title=title;else{slots.push(a==='복제'?{...structuredClone(s),id:uid(),title}:fresh(title));index=slots.length-1}})}else{const p=el('p');p.textContent=a==='초기화'?'‘'+s.title+'’ 슬롯의 캐시트를 최초 원본으로 복원하고, 이 슬롯의 분리 정보와 주입 설정을 초기화할까요?':'‘'+s.title+'’ 슬롯을 삭제할까요?';modal(a,p,()=>{if(a==='초기화')slots[index]={...fresh(s.title),id:s.id};else{slots.splice(index,1);for(const [chat,id] of Object.entries(state.bindings))if(id===s.id)delete state.bindings[chat];index=-1}})}}
const tools=[['+','새 슬롯'],['✎','이름 변경'],['▢','복제'],['×','삭제']];
const mobileSymbols=['plus','pencil','copy','trash-2'];
tools.forEach(([fallback,title],i)=>{
 const b=btn(q('#slot-actions'),fallback,title,()=>manage(title));
 b.replaceChildren(makeIcon(mobileSymbols[i]));
});
root.querySelectorAll('[data-lucide]').forEach(node=>node.replaceWith(makeIcon(node.dataset.lucide))); names.forEach(name=>q('#field').add(new Option(name)));q('#field').onchange=e=>{field=e.target.selectedIndex;render()};q('#slots').onchange=e=>{index=e.target.selectedIndex-1;render();saved()};q('#sheet').oninput=e=>{if(translationOn){e.target.value=cardTranslation?.display??slots[index]?.fields[field]??'';return}if(!slots[index])return;slots[index].fields[field]=e.target.value;refreshCardTokens();syncTranslationButton();saved()};
let cardTimer,cardRevision=0;
const countCache=new Map();
function refreshCardTokens(){
 const texts=[...(slots[index]?.fields??api.cardFields)],selected=field,revision=++cardRevision;
 clearTimeout(cardTimer);
 const totalLabel=q('#card-tokens'),fieldLabel=q('#field-tokens');
 const format=n=>Number.isFinite(n)?n.toLocaleString()+' 토큰':'— 토큰';
 fieldLabel.textContent=texts[selected]?'… 토큰':'0 토큰';
 totalLabel.textContent=texts.some(Boolean)?'… 토큰':'0 토큰';
 cardTimer=setTimeout(async()=>{
  const activeTexts=new Set(texts);
  for(const key of countCache.keys())if(!activeTexts.has(key))countCache.delete(key);
  function count(text){
   if(!text)return 0;
   if(!countCache.has(text)){
    const task=Promise.resolve().then(()=>SillyTavern.getContext().getTokenCountAsync(text)).catch(()=>{
     if(countCache.get(text)===task)countCache.delete(text);return NaN;
    });
    countCache.set(text,task);
   }
   return countCache.get(text);
  }
  const counts=await Promise.all(texts.map(count));
  if(revision!==cardRevision||!root.isConnected)return;
  fieldLabel.textContent=format(counts[selected]);
  totalLabel.textContent=format(counts.reduce((sum,n)=>sum+n,0));
 },300);
}
function tokenLabel(parent, name, group){
 const label=el('span');label.className='wk-tokens';label.title='입력된 본문의 예상 토큰 수';parent.append(label);
 let timer,revision=0;
 function refresh(){
  const text=group.text,version=++revision;clearTimeout(timer);
  function show(value){label.textContent=value+' 토큰';parent.setAttribute('aria-label',name+' 접기/펼치기 · '+label.textContent)}
  if(!text){show('0');return}
  show('…');
  timer=setTimeout(async()=>{
   if(!label.isConnected)return;
   try{const count=await SillyTavern.getContext().getTokenCountAsync(text);if(version===revision&&label.isConnected)show(Number.isFinite(count)?count.toLocaleString():'—')}
   catch{if(version===revision&&label.isConnected)show('—')}
  },300)
 }
 refresh();return refresh
}
const toastSwitch=q('[data-act=confirm-toast]');
function syncToastSwitch(){
 const on=api.noticesEnabled();
 toastSwitch.setAttribute('aria-checked',String(on));
 toastSwitch.title='캐시트 적용 확인 토스트 '+(on?'켜짐':'꺼짐');
}
toastSwitch.onclick=()=>{api.setNotices(!api.noticesEnabled());syncToastSwitch()};
syncToastSwitch();
const toggle=q('[data-act=enable]');toggle.onclick=()=>{api.setEnabled(!api.enabled());render()};function render(){const on=api.enabled();toggle.querySelector('.wk-switch-text').textContent=on?'ON':'OFF';toggle.setAttribute('aria-checked',String(on));toggle.title=on?'위브키트 사용 끄기':'위브키트 사용 켜기';clearTransfer();const s=slots[index];if(activeCategory!==null&&(!s||s.groups.filter((g,i)=>category(g,i)===activeCategory).length<2))activeCategory=null;if(!s)translationOn=false;q('#slots').replaceChildren(new Option('슬롯 미연결'),...slots.map(x=>new Option(x.title)));q('#slots').selectedIndex=index+1;q('#binding').textContent='채팅방 · '+here.chat+'　｜　'+(s?(api.compatible()?'적용 슬롯 · ':(api.enabled()?'Outlet 대기 · ':'사용 꺼짐 · '))+s.title:'원본 보기');q('#sheet').value=s?.fields[field]??api.cardFields[field];q('#sheet').readOnly=!s;refreshCardTokens();Array.from(q('#slot-actions').children).forEach((b,i)=>b.disabled=!!api.storageError||(!s&&i!==0&&!b.dataset.import));q('[data-act=expand]').disabled=!s;q('[data-act=reroll]').disabled=!s;q('#groups').replaceChildren();s?.groups.forEach((g,i)=>{const wrap=el('div'),row=el('div'),name=label(s.groups,i);if(activeCategory===null?s.groups.filter((x,j)=>category(x,j)===category(g,i)).length>1:category(g,i)!==activeCategory)return;if(activeCategory!==null)opened[i]=true;wrap.className='group';row.className='row';wrap.append(row);const fold=btn(row,'',name+' 접기/펼치기',()=>{opened[i]=!opened[i];render()},'fold');fold.setAttribute('aria-expanded',opened[i]);const dot=el('span');dot.textContent='●';dot.style.color=!g.enabled?'#939393':g.mode?'#85b893':'#82aee7';fold.append(opened[i]?'▾　':'▸　',dot,'　'+name);const refreshCount=tokenLabel(fold,name,g);
['상시','키워드'].forEach((label,m)=>btn(row,label,label+' 주입',()=>{g.mode=m;if(m)opened[i]=true;render();saved()},'mode').setAttribute('aria-pressed',g.mode===m));const check=el('input');check.type='checkbox';check.checked=g.enabled;check.title=name+' 활성화';check.setAttribute('aria-label',check.title);check.onchange=()=>{g.enabled=check.checked;render();saved()};row.append(check);const add=btn(row,'',categories[category(g,i)]+' 빈 엔트리 추가',()=>addEntry(category(g,i)));add.className='wk-entry-add';add.replaceChildren(makeIcon('plus'));add.disabled=!api.entrySupport;if(i>=3){const remove=btn(row,'',name+' 삭제',()=>{const note=el('p');note.textContent=name+' 내용을 삭제할까요?';modal('엔트리 삭제',note,()=>{s.groups.splice(i,1);opened.splice(i,1)})});remove.replaceChildren(makeIcon('trash-2'))}if(opened[i]){const detail=el('div');detail.className='details';const area=el('textarea');area.placeholder=name+' 내용 입력';area.setAttribute('aria-label',area.placeholder);area.value=g.text;area.dataset.wkGroup=String(i);area.readOnly=false;if(activeCategory!==null&&entryHeights.has(g))area.style.height=entryHeights.get(g);area.addEventListener('pointerup',()=>{if(activeCategory!==null&&area.style.height)entryHeights.set(g,area.style.height)});wireDrop(area,i);wireGroupPaste(area);wireTranslatedEditing(area,()=>g.text,value=>{g.text=value;refreshCount();saved()});area.oninput=()=>{if(translationOn){area.value=groupTranslations.get(area)?.display??g.text;return}g.text=area.value;refreshCount();syncTranslationButton();saved()};detail.append(area);if(g.mode){const keys=el('input');keys.placeholder='키워드 입력 · 비워 두면 Archive Lore 검색 대상';keys.setAttribute('aria-label',keys.placeholder);keys.value=g.keys;keys.oninput=()=>{g.keys=keys.value;saved()};detail.append(keys)}wrap.append(detail)}q('#groups').append(wrap)});renderCategory(s);renderTargets(s);refreshTranslation()}

function renderCategory(s){
 if(s&&activeCategory!==null&&s.groups.filter((g,i)=>category(g,i)===activeCategory).length<2)activeCategory=null;
 root.classList.toggle('wk-entries-expanded',activeCategory!==null&&!!s);
 root.closest('.wk-window')?.classList.toggle('wk-entries-window',activeCategory!==null&&!!s);
 const host=q('.notespane');let controls=q('#category-controls');
 if(!controls){controls=el('div');controls.id='category-controls';host.prepend(controls)}
 controls.replaceChildren();
 const heading=host.querySelector('h3');heading.hidden=activeCategory!==null;
 if(activeCategory===null){categories.forEach((name,c)=>{const n=s?.groups.filter((g,i)=>category(g,i)===c).length||0;if(n<2)return;const b=btn(controls,name+' · '+n,name+' 편집',()=>{activeCategory=c;render()});b.disabled=!s})}
 else {btn(controls,'← 돌아가기','분리 정보로 돌아가기',()=>{activeCategory=null;render()});const title=el('strong');title.textContent=categories[activeCategory]+' · '+['per','kink','NPC'][activeCategory];controls.append(title);const add=btn(q('#groups'),'＋ 엔트리 추가','엔트리 추가',()=>addEntry(activeCategory));add.disabled=!api.entrySupport;if(!api.entrySupport){const note=el('small');note.textContent='엔트리 추가는 서버 플러그인 업데이트와 재시작 후 사용할 수 있어요.';q('#groups').append(note)}}
}

for(const b of root.querySelectorAll('[data-tab]'))b.onclick=()=>{root.dataset.tab=b.dataset.tab;tabs()};function tabs(){if(root.dataset.tab==='notes')clearTransfer();root.querySelectorAll('nav button[data-tab]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===(root.dataset.tab||'card')))}tabs();
q('[data-act=reroll]').onclick=()=>manage('초기화');q('[data-act=expand]').onclick=()=>setExpanded(!root.classList.contains('wk-sheet-expanded'));
q('[data-act=collapse]').onclick=()=>setExpanded(false);
function setExpanded(on){
 root.classList.toggle('wk-sheet-expanded',on);
 root.closest('.wk-window')?.classList.toggle('wk-sheet-expanded-window',on);
 const b=q('[data-act=expand]');b.replaceChildren(makeIcon('expand'));b.title=b.ariaLabel=on?'확대 편집 닫기':'확대 편집';b.setAttribute('aria-pressed',String(on));
 q('[data-act=collapse]').hidden=!on;
 if(on){root.dataset.tab='card';tabs()}
}
root.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeCategory!==null&&!q('dialog').open){e.preventDefault();e.stopPropagation();activeCategory=null;render();return}if(e.key==='Escape'&&root.classList.contains('wk-sheet-expanded')&&!q('dialog').open){e.preventDefault();e.stopPropagation();setExpanded(false)}},{capture:true});
q('[data-act=backup]').onclick=async()=>{try{await flush();const blob=await api.backup(),link=el('a');link.href=URL.createObjectURL(blob);link.download='weave-kit-'+new Date().toISOString().slice(0,10)+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)}catch(e){api.showError(e.message)}};
q('[data-act=settings]').onclick=openPatchSettings;
const sheet=q('#sheet'),tray=q('#transfer'),undoLine=q('#undo-line');
let range=null,lastMove=null,selectionTimer=null,selecting=false,transferPressed=false,pressedRange=null;
const normalizeLines=text=>String(text??'').replace(/\r\n?/g,'\n');
function rawOffset(text,offset){
 let raw=0,normalized=0;
 while(raw<text.length&&normalized<offset){
  if(text[raw]==='\r'&&text[raw+1]==='\n')raw++;
  raw++;normalized++;
 }
 return raw;
}
function captureRange(){
 const slot=slots[index],start=sheet.selectionStart,end=sheet.selectionEnd,source=sheet.value;
 if(!slot||sheet.readOnly||end<=start||!source.slice(start,end).trim())return null;
 if(translationOn){
  if(!cardTranslation||cardTranslation.original!==slot.fields[field]||source!==cardTranslation.display)return null;
  const mapped=mapSelection(cardTranslation,start,end);
  if(!mapped)return null;
  return {...mapped,source:normalizeLines(slot.fields[field]),slot,field,original:slot.fields[field],translated:true};
 }
 return {start,end,source,slot,field,original:slot.fields[field]};
}
function clearTransfer(){
 clearTimeout(selectionTimer);selectionTimer=null;range=null;selecting=false;transferPressed=false;pressedRange=null;tray.hidden=true;undoLine.hidden=true;lastMove=null;
}
function selection(){
 if(transferPressed||sheet.readOnly||document.activeElement!==sheet||!slots[index])return;
 const start=sheet.selectionStart,end=sheet.selectionEnd;
 clearTimeout(selectionTimer);
 if(end<=start||!sheet.value.slice(start,end).trim()){range=null;tray.hidden=true;return}
 range=captureRange();
 if(!range){tray.hidden=true;return}
 tray.querySelector('span').textContent=range.translated?'선택한 문장 전체 이동 (원문 기준)':'선택한 부분 이동';
 if(selecting)return;
 selectionTimer=setTimeout(()=>{if(range&&!transferPressed&&!selecting)tray.hidden=false},180);
}
const listeners=new AbortController(),signal=listeners.signal;
// Keep the native mobile selection handles available while preventing translated edits.
function translatedLineEdit(mapping,start,end,type){
 if(start!==end)return null;
 const units=mapping.map.map(u=>({text:u.text,display:mapping.display.slice(u.displayStart,u.displayEnd),start:u.start,end:u.end,displayStart:u.displayStart,displayEnd:u.displayEnd}));
 let index,from,to,insert='';
 if(type==='insertLineBreak'||type==='insertParagraph'){
  // Snap only to a known sentence boundary; never guess a word-level alignment.
  const boundaries=[{index:0,pos:0,raw:0},...units.map((u,i)=>({index:i+1,pos:u.displayEnd,raw:u.end}))];
  const boundary=boundaries.reduce((best,x)=>Math.abs(x.pos-start)<Math.abs(best.pos-start)?x:best);
  index=boundary.index;from=to=boundary.raw;insert='\n';
  units.splice(index,0,{text:'\n',display:'\n'});
 }else if(type==='deleteContentBackward'||type==='deleteContentForward'){
  index=units.findIndex(u=>u.text==='\n'&&u.display==='\n'&&(type==='deleteContentBackward'?u.displayEnd===start:u.displayStart===start));
  if(index<0)return null;
  from=units[index].start;to=units[index].end;units.splice(index,1);
 }else return null;
 const original=mapping.original,rawFrom=rawOffset(original,from),rawTo=rawOffset(original,to);
 const newline=original.includes('\r\n')?'\r\n':original.includes('\r')&&!original.includes('\n')?'\r':'\n';
 const nextOriginal=original.slice(0,rawFrom)+(insert?newline:'')+original.slice(rawTo);
 let raw=0,display=0,caret=0;
 const map=units.map((u,i)=>{
  const start=raw,displayStart=display;raw+=u.text.length;display+=u.display.length;
  if(i<index+(insert?1:0))caret=display;
  return {text:u.text,start,end:raw,displayStart,displayEnd:display};
 });
 const nextDisplay=units.map(u=>u.display).join('');
 if(units.map(u=>u.text).join('')!==normalizeLines(nextOriginal))return null;
 return {mapping:{original:nextOriginal,display:nextDisplay,map},caret};
}
function wireTranslatedEditing(area,getOriginal,setOriginal){
 function getMapping(){return area===sheet?cardTranslation:groupTranslations.get(area)}
 function edit(type){
  if(!translationOn||translationLoading)return;
  const mapping=getMapping();
  if(!mapping||mapping.original!==getOriginal()||area.value!==mapping.display)return;
  const next=translatedLineEdit(mapping,area.selectionStart,area.selectionEnd,type);
  if(!next)return;
  if(area===sheet){clearTransfer();cardTranslation=next.mapping}else groupTranslations.set(area,next.mapping);
  setOriginal(next.mapping.original);area.value=next.mapping.display;area.setSelectionRange(next.caret,next.caret);
 }
 area.addEventListener('beforeinput',e=>{
  if(!translationOn)return;
  e.preventDefault();if(!e.isComposing)edit(e.inputType);
 },{signal});
 area.addEventListener('keydown',e=>{
  if(!translationOn||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
  const type={Enter:'insertLineBreak',Backspace:'deleteContentBackward',Delete:'deleteContentForward'}[e.key];
  if(type){e.preventDefault();edit(type)}
 },{signal});
 for(const event of ['paste','cut','drop'])area.addEventListener(event,e=>{if(translationOn)e.preventDefault()},{signal});
}
wireTranslatedEditing(sheet,()=>slots[index]?.fields[field],value=>{slots[index].fields[field]=value;refreshCardTokens();saved()});
sheet.addEventListener('pointerdown',()=>{transferPressed=false;pressedRange=null;selecting=true;clearTimeout(selectionTimer);tray.hidden=true},{signal});
function endSelection(){if(!selecting)return;selecting=false;selection()}
document.addEventListener('pointerup',endSelection,{signal});
document.addEventListener('pointercancel',endSelection,{signal});
for(const event of ['select','keyup','pointerup','selectionchange'])sheet.addEventListener(event,selection,{signal});
document.addEventListener('selectionchange',selection,{signal});
function separatedInsert(destination,start,end,part){
 const left=destination.slice(0,start),right=destination.slice(end);
 const prefix=left&&!/[\r\n]$/.test(left)&&!/^[\r\n]/.test(part)?'\n':'';
 const suffix=right&&!/[\r\n]$/.test(part)&&!/^[\r\n]/.test(right)?'\n':'';
 return {text:left+prefix+part+suffix+right,caret:left.length+prefix.length+part.length+suffix.length};
}
function relocate(source,start,end,destination,at){
 const part=source.slice(start,end);
 const position=at===undefined?destination.length:at;
 return {left:source.slice(0,start)+source.slice(end),right:separatedInsert(destination,position,position,part).text};
}
function wireGroupPaste(area){
 area.addEventListener('paste',e=>{
  if(area.readOnly||translationOn)return;
  const part=e.clipboardData?.getData('text/plain');
  if(!part)return;
  e.preventDefault();
  const next=separatedInsert(area.value,area.selectionStart,area.selectionEnd,normalizeLines(part));
  area.value=next.text;area.setSelectionRange(next.caret,next.caret);
  area.dispatchEvent(new Event('input',{bubbles:true}));
 });
}
function move(r,i,before,at){
 const s=slots[index];
 if(!r||!s||r.slot!==s||r.field!==field||r.original!==s.fields[field]||r.source!==normalizeLines(s.fields[field])||normalizeLines(s.groups[i].text)!==normalizeLines(before)){
  clearTransfer();api.showError('선택 내용이 변경되었습니다. 다시 선택해 주세요.');return false
 }
 const g=s.groups[i],original=s.fields[field],destination=g.text;
 const next=relocate(original,rawOffset(original,r.start),rawOffset(original,r.end),destination,at===undefined?undefined:rawOffset(destination,at));
 sheet.blur();sheet.setSelectionRange(r.translated?r.displayStart:r.start,r.translated?r.displayStart:r.start);
 s.fields[field]=next.left;g.text=next.right;opened[i]=true;
 render();lastMove={s,field,g,before:destination,source:original,next};undoLine.hidden=false;
 undoLine.querySelector('span').textContent=label(s.groups,i)+' 항목으로 옮겼어요.';saved();return true;
}
function renderTargets(slot,selectedRange){
 const host=q('#targets');host.replaceChildren();
 function choice(name,action){
  const b=btn(host,name,name+'으로 이동',()=>{const r=selectedRange||pressedRange||captureRange()||range;if(r)action(r)});b.type='button';
  b.addEventListener('pointerdown',e=>{pressedRange=selectedRange||captureRange()||range;if(pressedRange){transferPressed=true;clearTimeout(selectionTimer);e.preventDefault()}},{signal});
  b.addEventListener('pointercancel',()=>{pressedRange=null;transferPressed=false;selection()},{signal});
 }
 if(!slot)return;
 categories.forEach((name,c)=>choice(name,r=>{
  const entries=slot.groups.map((g,i)=>({g,i})).filter(({g,i})=>category(g,i)===c);
  if(entries.length===1){const {g,i}=entries[0];move(r,i,g.text);return}
  host.replaceChildren();selectedRange=r;
  choice('← 구역 선택',()=>renderTargets(slot,r));
  for(const {g,i} of entries)choice(label(slot.groups,i),chosen=>move(chosen,i,g.text));
 }));
}

document.addEventListener('pointerdown',e=>{if(!sheet.contains(e.target)&&!tray.contains(e.target)&&!tray.hidden){clearTimeout(selectionTimer);range=null;tray.hidden=true;transferPressed=false}},{signal});
q('#mobile-translate').onclick=()=>translate.click();
let dragging=null;
sheet.addEventListener('dragstart',e=>{
 if(translationOn||sheet.readOnly||sheet.selectionStart===sheet.selectionEnd)return;
 dragging=captureRange();if(!dragging)return;
 e.dataTransfer.effectAllowed='copy';
});
sheet.addEventListener('dragend',()=>dragging=null);
function wireDrop(area,i){
 area.addEventListener('dragover',e=>{if(dragging&&!area.readOnly)e.dataTransfer.dropEffect='copy'});
 area.addEventListener('drop',()=>{
  if(!dragging||area.readOnly||translationOn)return;
  const r=dragging,before=area.value,part=r.source.slice(r.start,r.end);
  function finish(e){
   e.stopImmediatePropagation();
   const at=area.selectionEnd-part.length;
   if(at>=0&&area.value===before.slice(0,at)+part+before.slice(at)){if(!move(r,i,before,at))area.value=before}
   else area.value=before;
  }
  area.addEventListener('input',finish,{capture:true,once:true});
  setTimeout(()=>area.removeEventListener('input',finish,true),0);
 });
} q('#undo').onclick=()=>{const m=lastMove;if(!m)return;
 if(m.s.groups.includes(m.g)&&m.s.fields[m.field]===m.next.left&&m.g.text===m.next.right){m.s.fields[m.field]=m.source;m.g.text=m.before;render();saved()}else clearTransfer()
};
sheet.addEventListener('input',clearTransfer); const sizeSlider=q('#type-size'),sizeValue=q('#type-value'),sizeMenu=q('#type-control');
function applyType(value){
 const n=Number(value);
 if(!Number.isInteger(n)||n<11||n>20)return;
 sizeSlider.value=n;sizeValue.textContent=n+'px';root.style.setProperty('--type-choice',n);
}
function syncType(){
 const choice=root.style.getPropertyValue('--type-choice');
 sizeSlider.value=choice||getComputedStyle(root).getPropertyValue('--type-default').trim();
 sizeValue.textContent=sizeSlider.value+'px';
}
let storedSize;
try{storedSize=localStorage.getItem('weave-kit-font-px')}catch{}
applyType(storedSize);syncType();
sizeMenu.addEventListener('toggle',syncType);
sizeSlider.oninput=()=>applyType(sizeSlider.value);
sizeSlider.onchange=()=>{try{localStorage.setItem('weave-kit-font-px',sizeSlider.value)}catch{}};
document.addEventListener('pointerdown',e=>{if(!sizeMenu.contains(e.target))sizeMenu.open=false},{signal:listeners.signal});
sizeMenu.onkeydown=e=>{if(e.key==='Escape'){sizeMenu.open=false;sizeMenu.querySelector('summary').focus()}}; const viewport=window.visualViewport;function fit(){if(viewport){root.parentElement.style.setProperty('--wk-visible',viewport.height+'px');root.parentElement.style.setProperty('--wk-visible-top',viewport.offsetTop+'px')}}viewport?.addEventListener('resize',fit);viewport?.addEventListener('scroll',fit);fit();q('[data-act=close]').onclick=api.close;
const bring=btn(q('#slot-actions'),'','캐릭터 / 슬롯 불러오기',async()=>{
 try{await flush();const library=await api.library();const sources=library.filter(c=>c.slots.length);if(!sources.length){api.showNotice('불러올 슬롯이 없습니다.');return}
 const box=el('div'),character=el('select'),slot=el('select');character.ariaLabel='출처 캐릭터';slot.ariaLabel='출처 슬롯';
 sources.forEach(c=>character.add(new Option(c.avatar)));function update(){slot.replaceChildren(...sources[character.selectedIndex].slots.map(s=>new Option(s.title)))}character.onchange=update;update();box.append(character,slot);
 modal('캐릭터 / 슬롯 불러오기',box,()=>{const copy=structuredClone(sources[character.selectedIndex].slots[slot.selectedIndex]);copy.id=uid();copy.title+=' (복사본)';slots.push(copy);index=slots.length-1})
 }catch(e){api.showError(e.message)}
});bring.replaceChildren(makeIcon('import'));bring.dataset.import='true';
if(api.storageError){q('#saved').textContent=api.storageError+' · 원본 보기만 가능';toggle.disabled=true;q('[data-act=backup]').disabled=true}render();return {flush,dispose(){translationRevision++;setExpanded(false);clearTimeout(selectionTimer);clearTimeout(cardTimer);cardRevision++;listeners.abort();clearTimeout(timer);viewport?.removeEventListener('resize',fit);viewport?.removeEventListener('scroll',fit)}}}
