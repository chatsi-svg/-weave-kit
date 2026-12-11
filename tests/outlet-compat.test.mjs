import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../plugins/weave-kit/index.mjs',import.meta.url),'utf8');
const start=source.indexOf('export function configureOutletRecall(');
const end=source.indexOf('\nfunction refreshOutletRecall',start);
assert.ok(start>=0&&end>start);
const configure=vm.runInNewContext('('+source.slice(start,end).replace('export ','')+')',
    {fs,path,randomUUID,spawnSync,process,digest:value=>createHash('sha256').update(value).digest('hex')});

function fixture(t){
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'weave-outlet-'));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const dir=path.join(root,'data/user/extensions/ordering');fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({homePage:'https://github.com/AmbasaS2/SillyTavern-LorebookOrdering'}));
    const recall=`const injectable = entry => !entry.disable && !entry.outletName && Number(entry.position) !== 7 && true;
function excerpt(entry){if(false||entry.disable||entry.outletName||Number(entry.position)===7||entry.STMB_slothSideNote||false)return;}`;
    const index=`function reserve(entries,run){for(const entry of entries){if (!run.selection.worlds.has(entry.world) || entry.disable || entry.ignoreBudget
                    || entry.outletName || Number(entry.position) === 7) continue;}}
function trim(entries,jev){for(const entry of entries){if (!jev.worlds.has(entry.world) || entry.outletName || Number(entry.position) === 7) continue;}}`;
    fs.writeFileSync(path.join(dir,'jevRecall.mjs'),recall);fs.writeFileSync(path.join(dir,'index.js'),index);
    return {root,dir,recall,index};
}

test('compatibility is idempotent, keeps exact backups and reapplies after an extension update',t=>{
    const f=fixture(t);
    assert.equal(configure(f.root).changed,true);
    assert.equal(configure(f.root).changed,false);
    const backups=fs.readdirSync(path.join(f.root,'.weave-kit-jev-backups'));
    assert.equal(backups.length,2);
    const saved=backups.flatMap(id=>fs.readdirSync(path.join(f.root,'.weave-kit-jev-backups',id)).map(name=>
        fs.readFileSync(path.join(f.root,'.weave-kit-jev-backups',id,name),'utf8')));
    assert.ok(saved.includes(f.recall));assert.ok(saved.includes(f.index));
    fs.writeFileSync(path.join(f.dir,'index.js'),f.index);
    assert.equal(configure(f.root).changed,true);
});

test('an unknown companion source stops before changing either file',t=>{
    const f=fixture(t);const changed=f.index.replace('|| entry.ignoreBudget','|| entry.customFlag');
    fs.writeFileSync(path.join(f.dir,'index.js'),changed);
    assert.throws(()=>configure(f.root),/호환 확인/);
    assert.equal(fs.readFileSync(path.join(f.dir,'jevRecall.mjs'),'utf8'),f.recall);
    assert.equal(fs.readFileSync(path.join(f.dir,'index.js'),'utf8'),changed);
});

test('a syntax failure cannot replace the installed files',t=>{
    const f=fixture(t);const invalid=f.index+'\nfunction {';
    fs.writeFileSync(path.join(f.dir,'index.js'),invalid);
    assert.throws(()=>configure(f.root),/문법 검사/);
    assert.equal(fs.readFileSync(path.join(f.dir,'jevRecall.mjs'),'utf8'),f.recall);
    assert.equal(fs.readFileSync(path.join(f.dir,'index.js'),'utf8'),invalid);
});
