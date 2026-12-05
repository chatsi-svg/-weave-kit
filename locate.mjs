#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {fileURLToPath} from 'node:url';

const {join,dirname}=path;
const home=os.homedir(), found=new Set();
const exists=fs.existsSync;
function entries(dir){try{return fs.readdirSync(dir,{withFileTypes:true})}catch{return []}}
function inspect(root){
 if(!root||!exists(join(root,'server.js'))||!exists(join(root,'public','script.js')))return false;
 try{if(JSON.parse(fs.readFileSync(join(root,'package.json'),'utf8')).name.toLowerCase()!=='sillytavern')return false}catch{return false}
 const data=join(root,'data');
 const dirs=[join(root,'public','scripts','extensions','third-party'),...entries(data).filter(e=>e.isDirectory()).map(e=>join(data,e.name,'extensions'))];
 for(const dir of dirs)for(const item of entries(dir)){
  if(!/^[-_]?weave[-_]kit$/i.test(item.name))continue;
  try{const m=JSON.parse(fs.readFileSync(join(dir,item.name,'manifest.json'),'utf8'));if(m.display_name==='Weave Kit')found.add(fs.realpathSync(root))}catch{}
 }
 return true;
}
function ancestors(start){for(let dir=start;dir;dir=dirname(dir)){inspect(dir);if(dirname(dir)===dir)break}}
ancestors(process.cwd());
if(process.platform==='linux'||process.platform==='android'){
 for(const item of entries('/proc')){
  if(!/^\d+$/.test(item.name))continue;
  try{const pid=join('/proc',item.name);if(fs.readFileSync(join(pid,'comm'),'utf8').trim()==='node')inspect(fs.readlinkSync(join(pid,'cwd')))}catch{}
 }
}
const skip=new Set(['node_modules','Library','AppData','Windows','System Volume Information','$RECYCLE.BIN','proc','sys','dev','run','snap','docker','containers','vendor']);
function search(starts){
 const queue=[...starts],seen=new Set();
 for(let i=0;i<queue.length;i++){
  const dir=queue[i];if(seen.has(dir))continue;seen.add(dir);
  if(inspect(dir))continue;
  for(const e of entries(dir))if(e.isDirectory()&&!e.isSymbolicLink()&&!e.name.startsWith('.')&&!skip.has(e.name))queue.push(join(dir,e.name));
 }
}
if(!found.size){
 const dirs=[home];
 if(process.platform==='linux')dirs.push('/opt','/srv','/var/www','/usr/local','/mnt','/media','/home');
 if(process.platform==='darwin')dirs.push('/Applications','/opt','/usr/local','/Volumes');
 if(process.platform==='win32')for(const c of 'CDEFGHIJKLMNOPQRSTUVWXYZ'){const drive=c+':\\';if(exists(drive))dirs.push(drive)}
 console.log('위브키트가 설치된 SillyTavern을 찾는 중…');search(dirs);
}
const roots=[...found];
if(!roots.length){console.error('이 환경에서 위브키트가 설치된 SillyTavern을 찾지 못했습니다. 확장 설치 여부를 확인하세요. Docker라면 SillyTavern 컨테이너 안에서 실행하세요.');process.exit(1)}
let root=roots[0];
if(roots.length>1){
 roots.forEach((r,i)=>console.log(i+1,r));
 if(!process.stdin.isTTY){console.error('여러 설치본이 있습니다. 대화형 터미널에서 다시 실행하세요.');process.exit(1)}
 const rl=createInterface({input:process.stdin,output:process.stdout});
 try{root=roots[Number(await rl.question('설치할 번호: '))-1]}finally{rl.close()}
 if(!root)process.exit(1);
}
console.log('설치 위치:',root);
const installer=fileURLToPath(new URL('./install.mjs',import.meta.url));
const result=spawnSync(process.execPath,[installer,root,'--plugin-only',...process.argv.slice(2).filter(a=>['--remove-archive','--remove-readers','--archive-only'].includes(a))],{stdio:'inherit'});
process.exitCode=result.status??1;
