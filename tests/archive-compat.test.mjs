import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
import {configureArchive} from '../archive-compat.mjs';
import {configureArchive as legacyInstall} from './fixtures/legacy-archive-compat.mjs';

const installer=fileURLToPath(new URL('../install.mjs',import.meta.url));
const read=file=>fs.readFileSync(file,'utf8');
const git=(dir,...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8'}).trim();
function fixture(t,{crlf=false,gitRepos=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'weave-archive-test-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const front=path.join(root,'data/user/extensions/archive-lore'),back=path.join(root,'plugins/archive-lore-server');
 const sources=[['archive-lore-before-native.txt',front,'archive-lore.js'],['archive-server-before-native.txt',back,'server/jobs.js']];
 const files=sources.map(([sample,dir,file])=>{
  fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});
  fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({display_name:'Archive Lore',js:'archive-lore-fork.js'}));
  const text=read(new URL('./fixtures/'+sample,import.meta.url));fs.writeFileSync(path.join(dir,file),crlf?text.replaceAll('\n','\r\n'):text);
  if(gitRepos){git(dir,'init','-q');git(dir,'config','user.email','fixture@example.invalid');git(dir,'config','user.name','Fixture');git(dir,'config','core.autocrlf','false');git(dir,'add','.');git(dir,'commit','-qm','Before native support');}
  return path.join(dir,file);
 });
 const sentinels=['public/script.js','public/scripts/world-info.js','data/user/weave-kit/slots.json','data/user/chats/chat.jsonl','data/user/worlds/book.json','data/user/extensions/Scenelog/index.js'];
 for(const file of sentinels){fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.writeFileSync(path.join(root,file),'untouched '+file);}
 const unchanged=()=>{for(const file of sentinels)assert.equal(read(path.join(root,file)),'untouched '+file);};
 return {root,front,back,files,unchanged,originals:files.map(read)};
}

test('unpatched old installs are not modified or given a new adapter',t=>{
 const f=fixture(t),result=configureArchive(f.root);
 assert.equal(result.cleaned,0);assert.equal(result.outdated,2);assert.equal(result.backupDir,undefined);
 assert.deepEqual(f.files.map(read),f.originals);f.unchanged();
});
for(const crlf of [false,true])for(const version of [1,2])test(`legacy v${version} migration preserves exact original bytes, backups and clean Git state: CRLF=${crlf}`,t=>{
 const f=fixture(t,{crlf,gitRepos:true});legacyInstall(f.root);
 if(version===1){
  fs.writeFileSync(f.files[0],read(f.files[0]).replace('globalThis.weaveKitArchiveSource?.(2)','globalThis.weaveKitArchiveSource?.()'));
  fs.writeFileSync(f.files[1],read(f.files[1]).replace("typeof e.constant==='boolean'&&e.disable===false",'e.constant===false&&e.disable===false'));
 }
 const patched=f.files.map(read);assert(git(f.front,'status','--porcelain'));assert(git(f.back,'status','--porcelain'));
 const result=configureArchive(f.root);
 assert.equal(result.cleaned,2);assert.deepEqual(f.files.map(read),f.originals);
 assert.equal(git(f.front,'status','--porcelain'),'');assert.equal(git(f.back,'status','--porcelain'),'');
 const backups=JSON.parse(read(path.join(result.backupDir,'files.json')));
 assert.deepEqual(backups.map(b=>read(path.join(result.backupDir,b.backup))),patched);
 assert.equal(configureArchive(f.root).cleaned,0);f.unchanged();
});

test('unrelated edits survive legacy removal instead of being reset to HEAD',t=>{
 const f=fixture(t,{gitRepos:true});legacyInstall(f.root);
 fs.appendFileSync(f.files[0],'\n// Unrelated custom edit\r\n');
 configureArchive(f.root);
 assert.equal(read(f.files[0]),f.originals[0]+'\n// Unrelated custom edit\r\n');
 assert(git(f.front,'diff','--','archive-lore.js').includes('Unrelated custom edit'));f.unchanged();
});

test('an unknown or partially edited adapter stops before either file is changed',t=>{
 const f=fixture(t);legacyInstall(f.root);
 fs.writeFileSync(f.files[1],read(f.files[1]).replace("throw Error('읽기 전용 슬롯입니다.')","throw Error('Custom slot guard')"));
 const before=f.files.map(read);
 assert.throws(()=>configureArchive(f.root),/알 수 없는 Archive Lore 연동 수정/);
 assert.deepEqual(f.files.map(read),before);assert(!fs.existsSync(path.join(f.root,'.weave-kit-archive-backups')));f.unchanged();
});

test('native support is never reversed, including the legacy removal command',t=>{
 const f=fixture(t);legacyInstall(f.root);
 for(const file of f.files)fs.writeFileSync(file,'export const WEAVE_KIT_ARCHIVE_PROTOCOL = 2;\n'+read(file));
 const before=f.files.map(read),result=configureArchive(f.root,true);
 assert.equal(result.native,2);assert.equal(result.cleaned,0);assert.deepEqual(f.files.map(read),before);
 const run=spawnSync(process.execPath,[installer,f.root,'--remove-archive'],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);assert.deepEqual(f.files.map(read),before);f.unchanged();
});

test('archive-only CLI migrates the adapter without invoking other installers or copying plugins',t=>{
 const f=fixture(t);legacyInstall(f.root);
 const run=spawnSync(process.execPath,[installer,f.root,'--archive-only'],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);assert.deepEqual(f.files.map(read),f.originals);f.unchanged();
 assert(!fs.existsSync(path.join(f.root,'plugins/weave-kit')));
});

test('automatic installer locator forwards archive-only without running other setup',t=>{
 const f=fixture(t);legacyInstall(f.root);
 fs.writeFileSync(path.join(f.root,'server.js'),'// locator fixture');
 fs.writeFileSync(path.join(f.root,'package.json'),JSON.stringify({name:'sillytavern'}));
 const extension=path.join(f.root,'data/user/extensions/weave-kit');fs.mkdirSync(extension);
 fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify({display_name:'Weave Kit'}));
 const locate=fileURLToPath(new URL('../locate.mjs',import.meta.url));
 const run=spawnSync(process.execPath,[locate,'--archive-only'],{cwd:f.root,encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);assert.deepEqual(f.files.map(read),f.originals);f.unchanged();
 assert(!fs.existsSync(path.join(f.root,'plugins/weave-kit')));
});

test('public extensions and linked duplicate installs are discovered only once',t=>{
 const f=fixture(t),parent=path.join(f.root,'public/scripts/extensions/third-party');fs.mkdirSync(parent,{recursive:true});
 fs.renameSync(f.front,path.join(parent,'archive-lore'));
 if(process.platform!=='win32')fs.symlinkSync(path.join(parent,'archive-lore'),f.front,'dir');
 legacyInstall(f.root);const result=configureArchive(f.root);
 assert.equal(result.cleaned,2);assert.equal(read(path.join(parent,'archive-lore/archive-lore.js')),f.originals[0]);f.unchanged();
});

test('migration unblocks a fast-forward update and leaves native code clean afterwards',t=>{
 const f=fixture(t,{gitRepos:true}),updates=[];
 for(const dir of [f.front,f.back]){
  const upstream=path.join(f.root,'upstream-'+updates.length);execFileSync('git',['clone','--quiet',dir,upstream]);
  git(upstream,'config','user.email','fixture@example.invalid');git(upstream,'config','user.name','Fixture');
  const file=dir===f.front?'archive-lore.js':'server/jobs.js',full=path.join(upstream,file);
  fs.writeFileSync(full,'export const WEAVE_KIT_ARCHIVE_PROTOCOL = 2;\n'+read(full));
  git(upstream,'add','.');git(upstream,'commit','-qm','Native slot reader');updates.push([dir,upstream]);
 }
 legacyInstall(f.root);
 for(const [dir,upstream] of updates){
  const result=spawnSync('git',['-C',dir,'pull','--ff-only',upstream],{encoding:'utf8'});
  assert.notEqual(result.status,0);assert.match(result.stderr,/local changes/);
 }
 configureArchive(f.root);
 for(const [dir,upstream] of updates){git(dir,'pull','--ff-only',upstream);assert.equal(git(dir,'status','--porcelain'),'');}
 assert.equal(configureArchive(f.root).native,2);
 for(const [dir] of updates)assert.equal(git(dir,'status','--porcelain'),'');f.unchanged();
});
