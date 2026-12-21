import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {configureReaders} from '../reader-compat.mjs';

test('CHAT_CLOSET native Weave Kit reader survives install and remove', t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'weave-closet-native-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'data/user/extensions/CHAT_CLOSET');
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({
  display_name:'끼끼의상실',
  homePage:'https://github.com/bongbong11/CHAT_CLOSET'
 }));
 const host=`async function weaveKitSource(ch){
  const kit=await globalThis.weaveKitReaderSource?.(ch);
  return kit;
 }
 async function sheet(ch){
  const kit=await weaveKitSource(ch);
  return kit?.sheet;
 }
 async function lore(kind,ch){
  const kit=kind==='character'?await weaveKitSource(ch):null;
  return kit?.books;
 }`;
 const file=path.join(dir,'host.js');
 fs.writeFileSync(file,host);
 configureReaders(root);
 assert.equal(fs.readFileSync(file,'utf8'),host);
 configureReaders(root,true);
 assert.equal(fs.readFileSync(file,'utf8'),host);
});
