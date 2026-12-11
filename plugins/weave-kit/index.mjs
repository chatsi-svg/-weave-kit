import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {execFile,spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import archiver from 'archiver';

export const info={id:'weave-kit',name:'Weave Kit',description:'Per-user character sheet and outlet storage'};
const digest=value=>createHash('sha256').update(value).digest('hex');
const officialSource='https://api.github.com/repos/chatsi-svg/-weave-kit/contents/plugins/weave-kit/index.mjs?ref=main';
const maxAssetSize=256*1024;
const pluginFile=fileURLToPath(import.meta.url);
const runningDigest=digest(fs.readFileSync(pluginFile));
const bootId=randomUUID();
const execFileAsync=promisify(execFile);
let updating=false;
let restartQueued=false;
let outletRecallStatus={installed:false,ready:false,changed:false};

// The companion currently excludes every outlet at candidate, excerpt and
// budget stages. Preserve its decision pipeline and the original outlet route.
export function configureOutletRecall(root){
    const directories=dir=>fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true})
        .filter(entry=>entry.isDirectory()||entry.isSymbolicLink()).map(entry=>path.join(dir,entry.name)):[];
    const parents=[path.join(root,'public/scripts/extensions/third-party'),
        ...directories(path.join(root,'data')).map(dir=>path.join(dir,'extensions'))];
    const rules={
        'jevRecall.mjs':[
            ['const injectable = entry => !entry.disable && !entry.outletName && Number(entry.position) !== 7 &&',
             "const injectable = entry => !entry.disable && (Number(entry.position) !== 7 || (typeof entry.outletName === 'string' && entry.outletName.trim().length > 0)) && /* Weave Kit outlet recall v1 */"],
            ['||entry.disable||entry.outletName||Number(entry.position)===7||entry.STMB_slothSideNote||',
             '||entry.disable||entry.STMB_slothSideNote|| /* Weave Kit outlet recall v1 */'],
        ],
        'index.js':[
            ['|| entry.ignoreBudget\n                    || entry.outletName || Number(entry.position) === 7) continue;',
             '|| entry.ignoreBudget) continue; /* Weave Kit outlet recall v1 */'],
            ['if (!jev.worlds.has(entry.world) || entry.outletName || Number(entry.position) === 7) continue;',
             'if (!jev.worlds.has(entry.world)) continue; /* Weave Kit outlet recall v1 */'],
        ],
    };
    const seen=new Set(),plan=[];
    let installed=false;
    for(const parent of parents)for(const folder of directories(parent)){
        const dir=fs.realpathSync(folder);
        if(seen.has(dir))continue;
        seen.add(dir);
        const manifest=path.join(dir,'manifest.json');
        if(!fs.existsSync(manifest))continue;
        let info;try{info=JSON.parse(fs.readFileSync(manifest,'utf8'))}catch{continue;}
        if(info.homePage!=='https://github.com/AmbasaS2/SillyTavern-LorebookOrdering')continue;
        installed=true;
        for(const [name,replacements] of Object.entries(rules)){
            const file=path.join(dir,name),original=fs.readFileSync(file,'utf8');
            let next=original.replaceAll('\r\n','\n');
            for(const [before,after] of replacements){
                if(next.includes(after))continue;
                if(next.split(before).length!==2)throw Error('예산 관리기의 아웃렛 처리 코드가 변경됐어요. 호환 확인이 필요합니다: '+name);
                next=next.replace(before,()=>after);
            }
            if(original.includes('\r\n'))next=next.replaceAll('\n','\r\n');
            if(next!==original)plan.push({file,name,original,next});
        }
    }
    const staged=[],applied=[];
    try{
        for(const item of plan){
            const backup=path.join(root,'.weave-kit-jev-backups',digest(item.original),item.name);
            fs.mkdirSync(path.dirname(backup),{recursive:true});
            if(!fs.existsSync(backup))fs.writeFileSync(backup,item.original,{flag:'wx'});
            const temp=item.file+'.'+randomUUID()+'.mjs';
            fs.writeFileSync(temp,item.next,{flag:'wx'});
            staged.push({...item,temp});
            const check=spawnSync(process.execPath,['--check',temp],{encoding:'utf8',timeout:10000,windowsHide:true});
            if(check.status!==0)throw Error('예산 관리기 호환 코드 문법 검사에 실패했어요.');
        }
        for(const item of staged){
            if(fs.readFileSync(item.file,'utf8')!==item.original)throw Error('호환 처리 중 예산 관리기 파일이 변경됐어요. 다시 시도해 주세요.');
            fs.renameSync(item.temp,item.file);applied.push(item);
        }
    }catch(error){
        for(const item of applied.reverse()){
            if(fs.readFileSync(item.file,'utf8')===item.next)fs.writeFileSync(item.file,item.original);
        }
        throw error;
    }finally{for(const item of staged)fs.rmSync(item.temp,{force:true});}
    return {installed,ready:installed,changed:plan.length>0};
}

function refreshOutletRecall(){
    let root=path.dirname(pluginFile);
    while(!fs.existsSync(path.join(root,'public/script.js'))||!fs.existsSync(path.join(root,'server.js'))){
        const parent=path.dirname(root);if(parent===root)return outletRecallStatus;
        root=parent;
    }
    outletRecallStatus=configureOutletRecall(root);
    return outletRecallStatus;
}

function restartMode(){
    if(!process.listenerCount('SIGTERM'))return null;
    if(process.env.WEAVE_KIT_AUTO_RESTART==='1')return 'supervisor';
    if(process.env.pm_id!==undefined){
        return process.env.autorestart==='false'||/\b0\b/.test(process.env.stop_exit_codes||'')?null:'supervisor';
    }
    if(process.platform!=='win32'&&typeof process.execve==='function')return 'exec';
    if(process.pid===1||process.env.INVOCATION_ID||fs.existsSync('/.dockerenv'))return null;
    return 'spawn';
}

async function prepareRestart(mode){
    if(mode==='supervisor')return ()=>{};
    const args=[process.execPath,...process.execArgv,...process.argv.slice(1)];
    if(mode==='exec'){
        const replace=()=>process.execve(process.execPath,args,process.env);
        process.once('exit',replace);
        return ()=>process.removeListener('exit',replace);
    }
    // Wait for the old process to fully exit before opening its listening port.
    const helper=`const {spawn}=require('node:child_process');
const config=JSON.parse(process.argv[1]);const deadline=Date.now()+90000;
const timer=setInterval(()=>{try{process.kill(config.pid,0)}catch(error){
if(error.code!=='ESRCH')return;clearInterval(timer);
const child=spawn(config.args[0],config.args.slice(1),{cwd:config.cwd,env:process.env,detached:true,windowsHide:true,stdio:'inherit'});
child.on('error',error=>{console.error('[Weave Kit] Restart failed',error);process.exitCode=1});child.unref();
}if(Date.now()>deadline){clearInterval(timer);console.error('[Weave Kit] Previous server did not stop.')}} ,250);
process.send('ready');process.disconnect();`;
    const child=spawn(process.execPath,['-e',helper,JSON.stringify({pid:process.pid,args,cwd:process.cwd()})],
        {cwd:process.cwd(),env:process.env,detached:true,windowsHide:true,stdio:['ignore','inherit','inherit','ipc']});
    try{
        await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(Error('Restart helper did not start')),5000);
            child.once('message',()=>{clearTimeout(timer);resolve()});
            child.once('error',error=>{clearTimeout(timer);reject(error)});
            child.once('exit',()=>{clearTimeout(timer);reject(Error('Restart helper stopped'))});
        });
    }catch(error){child.kill();throw error}
    child.unref();return ()=>child.kill();
}

function restartStatus(req,res){
    if(req.user?.profile?.admin!==true)return res.sendStatus(403);
    return res.set('Cache-Control','no-store').json({bootId,canRestart:!!restartMode(),restartMode:restartMode(),
        runningDigest,installedDigest:digest(fs.readFileSync(pluginFile)),features:['virtual-lore','outlet-jev'],outletRecall:outletRecallStatus});
}

async function restartPluginHost(req,res){
    if(req.user?.profile?.admin!==true)return res.sendStatus(403);
    const mode=restartMode();
    if(!mode)return res.status(409).json({error:'현재 실행 환경의 자동 재시작을 확인할 수 없어요. 서버를 한 번 직접 재시작해 주세요.'});
    if(updating||restartQueued)return res.status(409).json({error:'업데이트 또는 재시작이 진행 중이에요.'});
    if(digest(fs.readFileSync(pluginFile))===runningDigest)return res.json({status:'current'});
    restartQueued=true;
    let cancel;
    try{cancel=await prepareRestart(mode)}catch(error){restartQueued=false;console.error('[Weave Kit] Restart preparation failed',error);return res.status(500).json({error:'재시작 준비에 실패했어요. 실행 중인 서버는 유지됩니다.'})}
    res.once('finish',()=>setTimeout(()=>process.emit('SIGTERM','SIGTERM'),350));
    res.once('close',()=>{if(!res.writableFinished){cancel();restartQueued=false}});
    return res.json({status:'restarting',bootId,expectedDigest:digest(fs.readFileSync(pluginFile))});
}

async function readOfficialPlugin(){
    const response=await fetch(officialSource,{
        headers:{Accept:'application/vnd.github+json','User-Agent':'Weave-Kit'},
        signal:AbortSignal.timeout(15000),
    });
    if(!response.ok)throw Error(`GitHub plugin lookup failed (${response.status})`);
    const asset=await response.json();
    if(asset.type!=='file'||asset.encoding!=='base64'||typeof asset.content!=='string'||
        !Number.isInteger(asset.size)||asset.size<1||asset.size>maxAssetSize||
        asset.content.length>maxAssetSize*2||!(/^[a-f0-9]{40}$/).test(asset.sha)){
        throw Error('Invalid official plugin metadata');
    }
    const source=Buffer.from(asset.content,'base64');
    const gitHash=createHash('sha1').update(`blob ${source.length}\0`).update(source).digest('hex');
    if(source.length!==asset.size||gitHash!==asset.sha)throw Error('Official plugin failed integrity check');
    return source;
}

async function updatePlugin(req,res){
    if(req.user?.profile?.admin!==true)return res.sendStatus(403);
    if(updating||restartQueued)return res.status(409).json({error:'위브키트 업데이트 또는 재시작이 진행 중입니다.'});
    updating=true;
    let tempFile;
    try{
        const installed=fs.readFileSync(pluginFile);
        if(digest(installed)!==runningDigest)return res.json({status:'restart_required',restartRequired:true});

        const source=await readOfficialPlugin();
        if(installed.equals(source))return res.json({status:'current',restartRequired:false,outletRecall:refreshOutletRecall()});

        tempFile=path.join(path.dirname(pluginFile),`.${randomUUID()}.tmp.mjs`);
        fs.writeFileSync(tempFile,source,{flag:'wx',mode:fs.statSync(pluginFile).mode&0o777});
        await execFileAsync(process.execPath,['--check',tempFile],{timeout:10000,windowsHide:true});
        if(!installed.equals(fs.readFileSync(pluginFile)))return res.status(409).json({error:'업데이트 중 플러그인 파일이 변경되었습니다.'});
        fs.renameSync(tempFile,pluginFile);
        return res.json({status:'updated',restartRequired:true});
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
function loreMetadata(dir){const file=path.join(dir,'lore-settings.json');return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{}}
export function init(router){
    try{refreshOutletRecall()}catch(error){outletRecallStatus={installed:true,ready:false,changed:false,error:error.message};console.error('[Weave Kit] Outlet recall compatibility failed',error)}
    router.post('/update',updatePlugin);
    router.get('/restart/status',restartStatus);
    router.post('/restart',restartPluginHost);
    router.post('/library',(req,res)=>{const base=path.join(req.user.directories.root,'weave-kit');
        const states=fs.existsSync(base)?fs.readdirSync(base).filter(id=>/^[a-f0-9]{64}$/.test(id)).map(id=>read(path.join(base,id))).filter(Boolean):[];
        res.json(states.map(({avatar,slots})=>({avatar,slots})))});
    router.post('/state',(req,res)=>{const {avatar,original}=req.body,dir=folder(req,avatar);let state=read(dir);
        if(!state&&original){if(!fields(original)||!fs.existsSync(path.join(req.user.directories.characters,avatar)))return res.sendStatus(400);
            state={version:1,avatar,revision:0,original,slots:[],bindings:{}};write(dir,state)}
        if(state&&!state.lorebookName){
            const display=typeof req.body.name==='string'&&req.body.name.trim()?req.body.name.trim():avatar.replace(/\.png$/i,'');
            const name=display.slice(0,80).replace(/[\\/:*?"<>|&\x00-\x1f]/g,'_');
            const day=new Date().toISOString().slice(0,10);
            state={...state,lorebookName:'위브키트_'+name+'_'+day+'_'+digest(avatar).slice(0,8)};write(dir,state);
        }
        res.json(state?{...state,loreMetadata:loreMetadata(dir)}:null)});
    router.post('/lore-settings',(req,res)=>{
        const dir=folder(req,req.body.avatar),value=req.body.metadata;
        if(!read(dir)||!value||typeof value!=='object'||Array.isArray(value)||Object.hasOwn(value,'entries'))return res.sendStatus(400);
        const file=path.join(dir,'lore-settings.json'),tmp=path.join(dir,randomUUID()+'.tmp');
        try{fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file)}finally{fs.rmSync(tmp,{force:true})}
        res.json({ok:true});
    });
    router.post('/save',(req,res)=>{const {avatar,revision,slots,bindings}=req.body,dir=folder(req,avatar),current=read(dir);
        if(!current||revision!==current.revision)return res.status(409).send('다른 기기에서 수정했습니다. 다시 열어 주세요.');
        if(!validSlots(slots)||!bindings||typeof bindings!=='object'||Array.isArray(bindings)||!Object.values(bindings).every(id=>slots.some(s=>s.id===id)))return res.sendStatus(400);
        const next={...current,slots,bindings,revision:revision+1};write(dir,next);res.json({revision:next.revision})});
    router.post('/rename',(req,res)=>{const from=folder(req,req.body.before),to=folder(req,req.body.after);
        if(fs.existsSync(from)&&from!==to){if(fs.existsSync(to))return res.sendStatus(409);fs.renameSync(from,to);const state=read(to);write(to,{...state,avatar:req.body.after,revision:state.revision+1})}res.json({ok:true})});
    router.post('/backup',(req,res)=>{const base=path.join(req.user.directories.root,'weave-kit');const zip=archiver('zip',{zlib:{level:6}});
        res.attachment('weave-kit.zip');zip.on('error',err=>res.destroy(err));zip.pipe(res);
        if(fs.existsSync(base))for(const id of fs.readdirSync(base)){if(!/^[a-f0-9]{64}$/.test(id))continue;for(const name of ['state.json','lore-settings.json']){const file=path.join(base,id,name);if(fs.existsSync(file))zip.append(fs.readFileSync(file),{name:'weave-kit/'+id+'/'+name})}}
        zip.finalize()});
}
