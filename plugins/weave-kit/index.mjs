import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import archiver from 'archiver';

export const info={id:'weave-kit',name:'Weave Kit',description:'Per-user character sheet and outlet storage'};
const digest=value=>createHash('sha256').update(value).digest('hex');
function folder(req,avatar){
    if(typeof avatar!=='string'||!avatar.endsWith('.png')||path.basename(avatar)!==avatar||/[\\/:]/.test(avatar))throw Error('잘못된 카드 이름');
    return path.join(req.user.directories.root,'weave-kit',digest(avatar));
}
function fields(value){return Array.isArray(value)&&value.length===6&&value.every(x=>typeof x==='string')}
function validSlots(slots){
    return Array.isArray(slots)&&new Set(slots.map(s=>s.id)).size===slots.length&&slots.every(s=>typeof s.id==='string'&&typeof s.title==='string'&&fields(s.fields)&&Array.isArray(s.groups)&&s.groups.length===3&&s.groups.every(g=>typeof g.text==='string'&&typeof g.keys==='string'&&typeof g.enabled==='boolean'&&[0,1].includes(g.mode)));
}
function read(dir){const f=path.join(dir,'state.json');if(!fs.existsSync(f))return null;const obj=JSON.parse(fs.readFileSync(f,'utf8'));if(obj.version!==1||!fields(obj.original)||!validSlots(obj.slots)||!obj.bindings)throw Error('저장 형식 확인 필요');return obj}
function write(dir,obj){fs.mkdirSync(dir,{recursive:true});const tmp=path.join(dir,randomUUID()+'.tmp');try{fs.writeFileSync(tmp,JSON.stringify(obj));fs.renameSync(tmp,path.join(dir,'state.json'))}finally{fs.rmSync(tmp,{force:true})}}
export function init(router){
    router.post('/library',(req,res)=>{const base=path.join(req.user.directories.root,'weave-kit');
        const states=fs.existsSync(base)?fs.readdirSync(base).filter(id=>/^[a-f0-9]{64}$/.test(id)).map(id=>read(path.join(base,id))).filter(Boolean):[];
        res.json(states.map(({avatar,slots})=>({avatar,slots})))});
    router.post('/state',(req,res)=>{const {avatar,original}=req.body,dir=folder(req,avatar);let state=read(dir);
        if(!state&&original){if(!fields(original)||!fs.existsSync(path.join(req.user.directories.characters,avatar)))return res.sendStatus(400);
            state={version:1,avatar,revision:0,original,slots:[],bindings:{}};write(dir,state)}
        res.json(state)});
    router.post('/save',(req,res)=>{const {avatar,revision,slots,bindings}=req.body,dir=folder(req,avatar),current=read(dir);
        if(!current||revision!==current.revision)return res.status(409).send('다른 기기에서 수정했습니다. 다시 열어 주세요.');
        if(!validSlots(slots)||!bindings||typeof bindings!=='object'||Array.isArray(bindings)||!Object.values(bindings).every(id=>slots.some(s=>s.id===id)))return res.sendStatus(400);
        const next={...current,slots,bindings,revision:revision+1};write(dir,next);res.json({revision:next.revision})});
    router.post('/rename',(req,res)=>{const from=folder(req,req.body.before),to=folder(req,req.body.after);
        if(fs.existsSync(from)&&from!==to){if(fs.existsSync(to))return res.sendStatus(409);fs.renameSync(from,to);const state=read(to);write(to,{...state,avatar:req.body.after,revision:state.revision+1})}res.json({ok:true})});
    router.post('/backup',(req,res)=>{const base=path.join(req.user.directories.root,'weave-kit');const zip=archiver('zip',{zlib:{level:6}});
        res.attachment('weave-kit.zip');zip.on('error',err=>res.destroy(err));zip.pipe(res);
        if(fs.existsSync(base))for(const id of fs.readdirSync(base)){if(!/^[a-f0-9]{64}$/.test(id))continue;const file=path.join(base,id,'state.json');if(fs.existsSync(file))zip.append(fs.readFileSync(file),{name:'weave-kit/'+id+'/state.json'})}
        zip.finalize()});
}
