import fs from 'node:fs';
import path from 'node:path';

// Limit changes to the character-file import forms of the supported readers.
const sceneSheet=[
 ['source=[[\'DESCRIPTION\',card?.description]',"const kit=await globalThis.weaveKitReaderSource?.(character);\n            source=kit?.sheet ?? [['DESCRIPTION',card?.description]"],
];
const sceneLore=[
 ["const names=[...new Set(kind==='persona'?", "const kit=kind==='persona'?null:await globalThis.weaveKitReaderSource?.(context.characters?.[context.characterId]);\n    const names=[...new Set(kind==='persona'?"],
 ["?[...characterNames,...personaNames]:characterNames)];","?[...characterNames,...personaNames,...(kit?.books||[])]:[...characterNames,...(kit?.books||[])])];"],
 ["const data=await world.loadWorldInfo(book);","const data=kit&&book===kit.book?{entries:kit.entries}:await world.loadWorldInfo(book);"],
];
const closet=[
 ["const card=ch.data||ch;", "const card=ch.data||ch;\n   const kit=await globalThis.weaveKitReaderSource?.(ch);\n   if(kit){\n    if(!kit.sheet)throw Error('위브키트 슬롯의 캐시트가 비어 있습니다.');\n    return {kind,name:card.name||ch.name||c.name2||'캐릭터',source:kit.sheet};\n   }"],
 ["const names=kind==='character'?linkedCharacterBooks():await personaBookNames();", "const c=context();\n  const kit=kind==='character'?await globalThis.weaveKitReaderSource?.(c.characters?.[c.characterId]):null;\n  const names=kind==='character'?[...new Set([...linkedCharacterBooks(),...(kit?.books||[])])]:await personaBookNames();"],
 ["const data=await worldInfo.loadWorldInfo(book);","const data=kit&&book===kit.book?{entries:kit.entries}:await worldInfo.loadWorldInfo(book);"],
];
function directories(dir){
 return fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()||e.isSymbolicLink()).map(e=>path.join(dir,e.name)):[];
}
export function configureReaders(root,remove=false){
 const parents=[path.join(root,'public/scripts/extensions/third-party'),...directories(path.join(root,'data')).map(d=>path.join(d,'extensions'))];
 const seen=new Set(),detected=new Set();
 for(const parent of parents)for(const folder of directories(parent)){
  const dir=fs.realpathSync(folder);
  if(seen.has(dir))continue;
  seen.add(dir);
  const manifest=path.join(dir,'manifest.json');
  if(!fs.existsSync(manifest))continue;
  let info;try{info=JSON.parse(fs.readFileSync(manifest,'utf8'));}catch{continue;}
  const files=info.homePage==='https://github.com/chatsi-svg/Scenelog'
   ?[['src/ui/forms/bind.js',sceneSheet],['src/ui/forms/character.js',sceneLore]]
   :info.homePage==='https://github.com/bongbong11/CHAT_CLOSET'?[['host.js',closet]]:[];
  if(!files.length)continue;
  detected.add(info.homePage);
  // CHAT_CLOSET now reads Weave Kit slots itself. Keep its native adapter intact.
  if(info.homePage==='https://github.com/bongbong11/CHAT_CLOSET'){
   const host=fs.readFileSync(path.join(dir,'host.js'),'utf8');
   const native=['async function weaveKitSource(ch){','globalThis.weaveKitReaderSource?.(ch)','const kit=await weaveKitSource(ch);',"const kit=kind==='character'?await weaveKitSource("].every(part=>host.includes(part));
   if(native){console.log(info.display_name+': 자체 위브키트 연동 사용');continue;}
  }
  const plan=[];
  for(const [name,rules] of files){
   const file=path.join(dir,name),original=fs.readFileSync(file,'utf8');
   let next=original.replaceAll('\r\n','\n');
   for(const [before,after] of rules){
    if(next.includes(after)){if(remove)next=next.replace(after,()=>before);}
    else if(next.split(before).length===2){if(!remove)next=next.replace(before,()=>after);}
    else throw Error(info.display_name+' 연동 코드가 변경됐습니다: '+name);
   }
   if(original.includes('\r\n'))next=next.replaceAll('\n','\r\n');
   if(original!==next)plan.push({file,next});
  }
  for(const {file,next} of plan){
   const temp=file+'.weave-kit.tmp';fs.writeFileSync(temp,next,{flag:'wx'});fs.renameSync(temp,file);
  }
  console.log(info.display_name+': '+(remove?(plan.length?'위브키트 연동 해제 완료':'이미 연동 해제됨'):(plan.length?'캐시트·로어북 읽기 연동 완료':'이미 연동 완료됨')));
 }
 if(!remove){
  if(!detected.has('https://github.com/chatsi-svg/Scenelog'))console.log('씬로그: 설치되지 않아 건너뜀');
  if(!detected.has('https://github.com/bongbong11/CHAT_CLOSET'))console.log('끼끼의상실: 설치되지 않아 건너뜀');
 }
}
