import fs from 'node:fs';
import path from 'node:path';

// Legacy patterns are retained ONLY to remove old installer patches.
// Native Archive Lore supplies the reader; never add source edits again.
const front=[
 ['function books() { return resolveSearchBooks(baseBooks(), additionalBooks(), world_names); }',
 `function storedSearchBooks() { return resolveSearchBooks(baseBooks(), additionalBooks(), world_names); }
function kitSource() { return globalThis.weaveKitArchiveSource?.(); }
function books() { const names=storedSearchBooks(),kit=kitSource(); return kit?[...names,kit.name]:names; }`],
 ['async function loadBook(name) {',`async function loadBook(name) {
    if(name?.startsWith('weave-kit/') && name.endsWith('/archive')){
        const kit=kitSource();return name===kit?.name?structuredClone(kit.data):{entries:{}};
    }`],
 ['async function saveBook(name, data) {',`async function saveBook(name, data) {
    if(name?.startsWith('weave-kit/') && name.endsWith('/archive'))throw Error('이 항목은 Weave Kit 슬롯에서 편집하세요.');`],
 ['return {context,chat:{group:!!c.groupId',`const kit=['index','recall'].includes(kind)?kitSource():null;
        return {context,weaveKit:kit,chat:{group:!!c.groupId`],
 ['templates,books:books(),target:target()', 'templates,books:kit?[...storedSearchBooks(),kit.name]:storedSearchBooks(),target:target()'],
 ['!simulation && await backgroundRecall.prepare(type,trace)','!simulation && !kitSource() && await backgroundRecall.prepare(type,trace)'],
 ['const epoch=++generationEpoch;', 'const epoch=++generationEpoch, kitSnapshot=JSON.stringify(kitSource()??null);'],
 ['activeBooks=result.books;recalled=result.selected;', "if(kitSnapshot!==JSON.stringify(kitSource()??null))throw Error('검색 중 Weave Kit 슬롯이 바뀌었습니다. 다시 전송하세요.');\n        activeBooks=result.books;recalled=result.selected;"],
 ['clearPrompts();abort(true);error(e);','clearPrompts();abort(true);if(kitSnapshot!=="null" && e.name!=="AbortError" && globalThis.weaveKitArchiveError)globalThis.weaveKitArchiveError(e);else error(e);'],
 ['[...books(),name].filter(Boolean)','[...storedSearchBooks(),name].filter(Boolean)'],
];
const back=[
 ['input.books.length>100','input.books.length>(input.weaveKit?101:100)'],
 ['function validate(s,input,kind) {',`function virtualBook(input,name) {
        const kit=input.weaveKit;
        return kit && name===kit.name && /^weave-kit\\/[a-zA-Z0-9_-]+\\/archive$/.test(name) ? kit.data : null;
    }
    function validate(s,input,kind) {`],
 ['for(const book of input.books)if(!fs.existsSync(bookFile(s,book)))',`if(input.weaveKit){
            const kit=input.weaveKit, data=virtualBook(input,kit.name);
            if(!['index','recall'].includes(kind)||!input.books.includes(kit.name)||kit.name===input.target||!data?.entries||
               !Object.keys(data.entries).length||Object.keys(data.entries).length>3||
               !Object.entries(data.entries).every(([id,e])=>['0','1','2'].includes(id)&&e?.uid===Number(id)&&e.position===7&&
                   e.outletName===['per','kink','NPC'][id]&&e.constant===false&&e.disable===false&&Array.isArray(e.key)&&!e.key.length&&typeof e.content==='string'))
                throw Error('Weave Kit 검색 항목 형식을 확인해 주세요.');
        }
        for(const book of input.books)if(!virtualBook(input,book)&&!fs.existsSync(bookFile(s,book)))`],
 ['loadBook:async name=>{const file=bookFile(s,name)', 'loadBook:async name=>{const kit=virtualBook(input,name);if(kit)return structuredClone(kit);const file=bookFile(s,name)'],
 ['saveBook:async(name,data)=>{const live=', "saveBook:async(name,data)=>{if(virtualBook(input,name))throw Error('읽기 전용 슬롯입니다.');const live="],
 ["input.books.map(book=>fs.readFileSync(bookFile(s,book),'utf8'))","input.books.map(book=>virtualBook(input,book)?JSON.stringify(virtualBook(input,book)):fs.readFileSync(bookFile(s,book),'utf8'))"],
];
function dirs(root){
 return fs.existsSync(root)?fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()||e.isSymbolicLink()).map(e=>path.join(root,e.name)):[];
}
export function configureArchive(root){
 const changes=new Map(),seen=new Set();
 let native=0,outdated=0;
 function plan(dir,file,rules){
  const manifest=path.join(dir,'manifest.json');
  if(!fs.existsSync(manifest)||!fs.existsSync(path.join(dir,file)))return;
  const m=JSON.parse(fs.readFileSync(manifest,'utf8'));
  if(m.js!=='archive-lore-fork.js'||m.display_name!=='Archive Lore')return;
  const target=fs.realpathSync(path.join(dir,file));
  if(seen.has(target))return;
  seen.add(target);
  const original=fs.readFileSync(target,'utf8');
  // Official integration is committed upstream. Even --remove-archive must
  // leave it intact, rather than reversing code that now belongs to Archive.
  const protocol=original.match(/^export\s+const\s+WEAVE_KIT_ARCHIVE_PROTOCOL\s*=\s*(\d+)\s*;/m);
  if(Number(protocol?.[1])>=2){native++;return;}
  outdated++;
  const markers=rules===front?/\b(?:weaveKitArchiveSource|weaveKitArchiveError|kitSource|kitSnapshot|storedSearchBooks)\b/:/\b(?:weaveKit|virtualBook)\b/;
  if(!markers.test(original))return;
  let modified=original;
  const legacy=rules===front?'globalThis.weaveKitArchiveSource?.()':'e.constant===false&&e.disable===false';
  const current=rules===front?'globalThis.weaveKitArchiveSource?.(2)':"typeof e.constant==='boolean'&&e.disable===false";
  for(const [before,after] of rules){
   const variants=[...new Set([after,after.replace(legacy,current)])]
    .flatMap(text=>[...new Set([text,text.replaceAll('\n','\r\n')])]);
   const matches=variants.filter(text=>modified.includes(text));
   // Only undo a complete, recognized legacy patch. Customized/partial
   // adapters need inspection; do not guess or reset unrelated local work.
   if(matches.length!==1||modified.split(matches[0]).length!==2)
    throw Error('알 수 없는 Archive Lore 연동 수정이 있어 파일을 그대로 보존했습니다: '+target);
   const from=matches[0],to=from.includes('\r\n')?before.replaceAll('\n','\r\n'):before;
   modified=modified.replace(from,()=>to);
  }
  if(markers.test(modified))throw Error('확인하지 못한 Archive Lore 연동 코드가 남아 파일을 그대로 보존했습니다: '+target);
  changes.set(target,{original,modified});
 }
 const users=dirs(path.join(root,'data'));
 for(const parent of [path.join(root,'public/scripts/extensions/third-party'),...users.map(d=>path.join(d,'extensions'))]){
  for(const dir of dirs(parent))plan(dir,'archive-lore.js',front);
 }
 for(const dir of dirs(path.join(root,'plugins')))plan(dir,'server/jobs.js',back);
 let backupDir;
 if(changes.size){
  // Back up every original before changing either the extension or the server.
  for(const [file,{original}] of changes)if(fs.readFileSync(file,'utf8')!==original)
   throw Error('확인 중 Archive Lore 파일이 바뀌어 정리를 중단했습니다: '+file);
  const backups=path.join(root,'.weave-kit-archive-backups');fs.mkdirSync(backups,{recursive:true,mode:0o700});
  backupDir=fs.mkdtempSync(path.join(backups,'migration-'));
  const files=[];
  for(const [file] of changes){
   const backup=files.length+'-'+path.basename(file);fs.copyFileSync(file,path.join(backupDir,backup),fs.constants.COPYFILE_EXCL);
   files.push({file,backup});
  }
  fs.writeFileSync(path.join(backupDir,'files.json'),JSON.stringify(files,null,2),{flag:'wx',mode:0o600});
  for(const [file,{original,modified}] of changes){
   if(fs.readFileSync(file,'utf8')!==original)throw Error('정리 중 Archive Lore 파일이 바뀌었습니다. 백업: '+backupDir);
   const temp=file+'.weave-kit.tmp';
   fs.writeFileSync(temp,modified,{flag:'wx',mode:fs.statSync(file).mode});fs.renameSync(temp,file);
  }
  console.log('Archive Lore의 기존 위브키트 연동 패치만 정리했습니다. 백업: '+backupDir);
 }
 if(outdated)console.log('아카이브 로어 확장과 서버 플러그인을 최신 버전(서버 0.3.27 이상)으로 업데이트한 뒤 서버를 재시작하세요. 새 연동 패치는 추가하지 않습니다.');
 else if(native)console.log('Archive Lore: 이미 정식 위브키트 연동을 사용합니다. 아카이브 파일은 수정하지 않았습니다.');
 else console.log('Archive Lore: 설치되지 않았거나 지원 파일을 찾지 못해 건너뜀');
 return {cleaned:changes.size,native,outdated,backupDir};
}
