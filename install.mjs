import fs from 'node:fs';
import {configureReaders} from './reader-compat.mjs';
import {configureArchive} from './archive-compat.mjs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const src=path.dirname(fileURLToPath(import.meta.url));
function findServer(start){
 for(let dir=start;;dir=path.dirname(dir)){
  if(fs.existsSync(path.join(dir,'public/script.js'))&&fs.existsSync(path.join(dir,'server.js')))return dir;
  if(dir===path.dirname(dir))return null;
 }
}
const root=process.argv[2]?path.resolve(process.argv[2]):findServer(src)||findServer(process.cwd());
if(!root)throw Error('SillyTavern 설치 경로를 마지막 인수로 지정하세요.');
if(process.argv.includes('--archive-only')){configureArchive(root);process.exit(0)}
if(process.argv.includes('--remove-readers')){configureReaders(root,true);process.exit(0)}
if(!process.argv.includes('--remove-archive'))configureReaders(root);
configureArchive(root,process.argv.includes('--remove-archive'));
if(process.argv.includes('--remove-archive'))process.exit(0);
const file=path.join(root,'public/script.js');
let script=fs.readFileSync(file,'utf8');
const start=script.indexOf('export function getCharacterCardFieldsLazy('),end=script.indexOf('return createLazyFields(resolvers);',start);
if(start<0||end<0)throw Error('지원하지 않는 캐시트 처리 버전');
let fn=script.slice(start,end);
const marker='/* Weave Kit read-only prompt view */';
const cardAlready=fn.includes(marker);
if(!fn.includes(marker)){
 const anchor='const character = characters[currentChid];';
 const expected=[anchor,'chat_metadata.system_prompt ||','chat_metadata.scenario ||','chat_metadata.mes_example ||'];
 if(expected.some(s=>fn.split(s).length!==2))throw Error('캐시트 처리 코드가 달라 설치를 중단합니다.');
 fn=fn.replace(anchor,`const sourceCard = characters[currentChid];
    ${marker}
    const slot = !selected_group && sourceCard && globalThis.weaveKitCardFields?.(sourceCard);
    const character = slot ? { ...sourceCard, ...slot, data: { ...sourceCard.data, ...slot } } : sourceCard;`);
 for(const k of ['system_prompt','scenario','mes_example'])fn=fn.replace('chat_metadata.'+k+' ||','(!slot && chat_metadata.'+k+') ||');
 script=script.slice(0,start)+fn+script.slice(end);
}
console.log(cardAlready?'캐시트 연동: 이미 적용됨':'캐시트 연동: 새로 적용');
// Retain ST's slash-command diagnostics and fallback when the extension is off.
const worldFile=path.join(root,'public/scripts/world-info.js');
if(fs.existsSync(worldFile)){
 const original=fs.readFileSync(worldFile,'utf8');
 const actions={getEntriesFromFile:'항목 조회',createEntryCallback:'항목 생성',setEntryFieldCallback:'항목 수정'};
 let next=original;
 for(const [fn,title] of Object.entries(actions)){
  const start=next.indexOf('async function '+fn+'(');
  if(start<0)continue;
  const end=next.indexOf('\n    }',start);
  if(end<0)continue;
  const body=next.slice(start,end);
  if(body.includes('weaveKitWorldFileWarning'))continue;
  const updated=body.replace(/toastr\.warning\((?:'Valid World Info file name is required'|t`Valid World Info file name is required`)\);/,line=>
   `if (!globalThis.weaveKitWorldFileWarning?.(file, '${title}')) ${line}`);
  next=next.slice(0,start)+updated+next.slice(end);
 }
 const lookup="await getEntriesFromFile(file, { args, unnamed: { uid }, callbackName: 'getTimedEffectCallback' })";
 const provider="globalThis.weaveKitTimedEntries?.(file) ?? ";
 if(!next.includes(provider+lookup)){
  if(next.split(lookup).length!==2)throw Error('월드 인포 지속 효과 조회 코드를 확인해 주세요. 현재 버전은 연동할 수 없습니다.');
  next=next.replace(lookup,provider+lookup);
 }
 if(next!==original){
  const temp=worldFile+'.weave-kit.tmp';fs.writeFileSync(temp,next,{flag:'wx'});fs.renameSync(temp,worldFile);
  console.log('World Info 연동: 적용 완료');
 }else console.log('World Info 연동: 이미 적용됨');
}else throw Error('World Info 파일을 찾지 못했습니다.');
const publicExtensions=path.join(root,'public/scripts/extensions/third-party');
const inExtensionDir=path.dirname(src)===publicExtensions || path.basename(path.dirname(src))==='extensions';
if(!inExtensionDir&&!process.argv.includes('--plugin-only')){
 const uiPath=path.join(publicExtensions,'weave-kit');
 fs.mkdirSync(uiPath,{recursive:true});
 for(const name of ['manifest.json','index.js','virtual-lore.js','editor.js','editor.html','style.css']){
  fs.copyFileSync(path.join(src,name),path.join(uiPath,name));
 }
}
const plugin='plugins/weave-kit';
const pluginSrc=path.join(src,plugin),pluginDest=path.join(root,plugin);
const existed=fs.existsSync(pluginDest);
function sameFiles(from,to){
 return fs.readdirSync(from,{withFileTypes:true}).every(e=>{
  const a=path.join(from,e.name),b=path.join(to,e.name);
  if(!fs.existsSync(b))return false;
  if(e.isDirectory())return fs.statSync(b).isDirectory()&&sameFiles(a,b);
  return fs.statSync(b).isFile()&&fs.readFileSync(a).equals(fs.readFileSync(b));
 });
}
if(existed&&sameFiles(pluginSrc,pluginDest))console.log('위브키트 서버 플러그인: 이미 최신 상태');
else{
 fs.cpSync(pluginSrc,pluginDest,{recursive:true});
 console.log(existed?'위브키트 서버 플러그인: 업데이트 완료':'위브키트 서버 플러그인: 설치 완료');
}
if(script!==fs.readFileSync(file,'utf8')){
 const temp=file+'.weave-kit.tmp';fs.writeFileSync(temp,script,{flag:'wx'});fs.renameSync(temp,file);
}
const {configureOutletRecall}=await import(pathToFileURL(path.join(pluginDest,'index.mjs')).href);
const outletRecall=configureOutletRecall(root);
console.log(outletRecall.installed?(outletRecall.changed?'예산 관리기: 아웃렛 Jev 연동 적용 완료':'예산 관리기: 아웃렛 Jev 연동 확인 완료'):'예산 관리기: 설치되지 않아 건너뜀');
console.log('Weave Kit 설치 완료. config.yaml에서 enableServerPlugins: true를 확인한 뒤 서버를 재시작하세요.');
