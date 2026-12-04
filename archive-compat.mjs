import fs from 'node:fs';
import path from 'node:path';

// Reversible edits to Archive Lore's reader. Guard every anchor before writing.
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
export function configureArchive(root,remove=false){
 const changes=new Map();
 function plan(dir,file,rules){
  const manifest=path.join(dir,'manifest.json');
  if(!fs.existsSync(manifest)||!fs.existsSync(path.join(dir,file)))return;
  const m=JSON.parse(fs.readFileSync(manifest,'utf8'));
  if(m.js!=='archive-lore-fork.js'||m.display_name!=='Archive Lore')return;
  const target=fs.realpathSync(path.join(dir,file));
  if(changes.has(target))return;
  const original=fs.readFileSync(target,'utf8');
  let modified=original.replaceAll('\r\n','\n');
  const legacy=rules===front?'globalThis.weaveKitArchiveSource?.()':'e.constant===false&&e.disable===false';
  const current=rules===front?'globalThis.weaveKitArchiveSource?.(2)':"typeof e.constant==='boolean'&&e.disable===false";
  for(const [before,after] of rules){
   if(after.includes(legacy)&&modified.includes(after.replace(legacy,current)))
    modified=modified.replace(after.replace(legacy,current),()=>after);
   const [from,to]=remove?[after,before]:[before,after];
   if(modified.includes(after)){if(!remove)continue;}
   else if(remove&&modified.includes(before))continue;
   if(modified.split(from).length!==2)throw Error('Archive Lore 연동 버전을 확인해 주세요: '+file);
   modified=modified.replace(from,()=>to);
  }
  if(!remove){
   for(const [,after] of rules)if(after.includes(legacy))
    modified=modified.replace(after,()=>after.replace(legacy,current));
  }
  if(original.includes('\r\n'))modified=modified.replaceAll('\n','\r\n');
  changes.set(target,{original,modified});
 }
 const users=dirs(path.join(root,'data'));
 for(const parent of [path.join(root,'public/scripts/extensions/third-party'),...users.map(d=>path.join(d,'extensions'))]){
  for(const dir of dirs(parent))plan(dir,'archive-lore.js',front);
 }
 for(const dir of dirs(path.join(root,'plugins')))plan(dir,'server/jobs.js',back);
 for(const [file,{original,modified}] of changes){
  if(original===modified)continue;
  const temp=file+'.weave-kit.tmp';fs.writeFileSync(temp,modified,{flag:'wx'});fs.renameSync(temp,file);
 }
 if(changes.size)console.log(remove?'Archive Lore 연동 해제 완료':'Archive Lore 슬롯 검색 연동 완료');
}
