import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import archiver from 'archiver';

export const info={id:'weave-kit',name:'Weave Kit',description:'Per-user character sheet and outlet storage'};
const digest=value=>createHash('sha256').update(value).digest('hex');
const repository='https://github.com/chatsi-svg/-weave-kit';
const latestRelease='https://api.github.com/repos/chatsi-svg/-weave-kit/releases/latest';
const assetName='weave-kit-server.mjs';
const maxAssetSize=256*1024;
const pluginFile=fileURLToPath(import.meta.url);
const runningDigest=digest(fs.readFileSync(pluginFile));
const execFileAsync=promisify(execFile);
let updating=false;

async function updatePlugin(req,res){
    if(req.user?.profile?.admin!==true)return res.sendStatus(403);
    if(updating)return res.status(409).json({error:'위브키트 업데이트가 진행 중입니다.'});
    updating=true;
    let tempFile;
    try{
        const installed=fs.readFileSync(pluginFile);
        if(digest(installed)!==runningDigest)return res.json({status:'restart_required',restartRequired:true});

        const releaseResponse=await fetch(latestRelease,{
            headers:{Accept:'application/vnd.github+json','User-Agent':'Weave-Kit'},
            signal:AbortSignal.timeout(15000),
        });
        if(releaseResponse.status===404)return res.json({status:'unavailable',restartRequired:false});
        if(!releaseResponse.ok)throw Error(`GitHub release lookup failed (${releaseResponse.status})`);
        const release=await releaseResponse.json();
        const asset=release.assets?.find(item=>item.name===assetName);
        if(!asset)return res.json({status:'unavailable',restartRequired:false});
        if(!/^[A-Za-z0-9._-]+$/.test(release.tag_name)||!Number.isInteger(asset.size)||
            asset.size<1||asset.size>maxAssetSize||!/^sha256:[a-f0-9]{64}$/.test(asset.digest)){
            throw Error('Invalid server release asset metadata');
        }
        if(asset.digest===`sha256:${runningDigest}`)return res.json({status:'current',restartRequired:false,release:release.tag_name});

        const url=`${repository}/releases/download/${encodeURIComponent(release.tag_name)}/${assetName}`;
        const download=await fetch(url,{signal:AbortSignal.timeout(30000)});
        if(!download.ok||!download.body)throw Error(`Server plugin download failed (${download.status})`);
        const chunks=[];
        let size=0;
        for await(const chunk of download.body){
            size+=chunk.length;
            if(size>asset.size)throw Error('Unexpected server plugin download size');
            chunks.push(chunk);
        }
        const source=Buffer.concat(chunks);
        if(size!==asset.size||asset.digest!==`sha256:${digest(source)}`)throw Error('Server plugin download failed integrity check');

        tempFile=path.join(path.dirname(pluginFile),`.${randomUUID()}.tmp.mjs`);
        fs.writeFileSync(tempFile,source,{flag:'wx',mode:fs.statSync(pluginFile).mode&0o777});
        await execFileAsync(process.execPath,['--check',tempFile],{timeout:10000,windowsHide:true});
        if(!installed.equals(fs.readFileSync(pluginFile)))return res.status(409).json({error:'업데이트 중 플러그인 파일이 변경되었습니다.'});
        fs.renameSync(tempFile,pluginFile);
        return res.json({status:'updated',restartRequired:true,release:release.tag_name});
    }catch(error){
        console.error('[Weave Kit] Server plugin update failed',error);
        return res.status(502).json({error:'위브키트 서버 플러그인을 업데이트하지 못했습니다. 서버 로그를 확인해 주세요.'});
    }finally{
        updating=false;
        if(tempFile){
            try{fs.rmSync(tempFile,{force:true})}
            catch(error){console.error('[Weave Kit] Could not remove temporary update file',error)}
        }
    }
}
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
    router.post('/update',updatePlugin);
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
