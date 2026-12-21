import fs from 'node:fs';
import {configureReaders} from './reader-compat.mjs';
import {configureArchive} from './archive-compat.mjs';
import {applyCorePatch, removeCorePatch} from './plugins/weave-kit/core-patch.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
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
if(process.argv.includes('--remove-core-patch')){
 const removed=removeCorePatch(root);
 console.log(removed.script==='removed'?'캐시트 연동: 패치 제거 완료':'캐시트 연동: 이미 순정 상태');
 console.log(removed.world==='removed'?'World Info 연동: 패치 제거 완료':'World Info 연동: 이미 순정 상태');
 process.exit(0);
}
const applied=applyCorePatch(root);
console.log(applied.script==='already'?'캐시트 연동: 이미 적용됨':'캐시트 연동: 새로 적용');
console.log(applied.world==='already'?'World Info 연동: 이미 적용됨':'World Info 연동: 적용 완료');
const publicExtensions=path.join(root,'public/scripts/extensions/third-party');
const inExtensionDir=path.dirname(src)===publicExtensions || path.basename(path.dirname(src))==='extensions';
if(!inExtensionDir&&!process.argv.includes('--plugin-only')){
 const uiPath=path.join(publicExtensions,'weave-kit');
 fs.mkdirSync(uiPath,{recursive:true});
 for(const name of ['manifest.json','index.js','editor.js','editor.html','style.css']){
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
console.log('Weave Kit 설치 완료. config.yaml에서 enableServerPlugins: true를 확인한 뒤 서버를 재시작하세요.');
