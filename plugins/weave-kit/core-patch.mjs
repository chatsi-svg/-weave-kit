import fs from 'node:fs';
import path from 'node:path';

const CARD_MARKER = '/* Weave Kit read-only prompt view */';
const CARD_ANCHOR = 'const character = characters[currentChid];';
const CARD_FIELDS = ['system_prompt', 'scenario', 'mes_example'];

const WORLD_ACTIONS = {
    getEntriesFromFile: '항목 조회',
    createEntryCallback: '항목 생성',
    setEntryFieldCallback: '항목 수정',
};
const TIMED_LOOKUP = "await getEntriesFromFile(file, { args, unnamed: { uid }, callbackName: 'getTimedEffectCallback' })";
const TIMED_PROVIDER = 'globalThis.weaveKitTimedEntries?.(file) ?? ';

function writeAtomic(targetPath, content) {
    const tempPath = `${targetPath}.weave-kit.tmp`;
    try {
        fs.writeFileSync(tempPath, content, { flag: 'wx' });
        fs.renameSync(tempPath, targetPath);
    } catch (error) {
        try { fs.rmSync(tempPath, { force: true }); } catch {}
        throw error;
    }
}

function getCardSlice(script) {
    const start = script.indexOf('export function getCharacterCardFieldsLazy(');
    const end = script.indexOf('return createLazyFields(resolvers);', start);
    if (start < 0 || end < 0) throw Error('지원하지 않는 캐시트 처리 버전입니다.');
    return { start, end, fn: script.slice(start, end) };
}

/**
 * 실리태번 본체 파일의 위브키트 패치 적용 상태를 확인합니다.
 */
export function getPatchStatus(root) {
    const scriptPath = path.join(root, 'public/script.js');
    const worldPath = path.join(root, 'public/scripts/world-info.js');
    const scriptExists = fs.existsSync(scriptPath);
    const worldExists = fs.existsSync(worldPath);

    let scriptPatched = false;
    if (scriptExists) {
        const script = fs.readFileSync(scriptPath, 'utf8');
        scriptPatched = script.includes(CARD_MARKER);
    }

    let worldPatched = false;
    if (worldExists) {
        const world = fs.readFileSync(worldPath, 'utf8');
        worldPatched = world.includes('weaveKitWorldFileWarning') || world.includes('weaveKitTimedEntries');
    }

    return {
        scriptExists,
        worldExists,
        scriptPatched,
        worldPatched,
        patched: scriptPatched || worldPatched,
        fullyPatched: scriptPatched && worldPatched,
    };
}

/**
 * 실리태번 본체(script.js, world-info.js)에 위브키트 연동을 적용합니다.
 */
export function applyCorePatch(root) {
    const scriptPath = path.join(root, 'public/script.js');
    if (!fs.existsSync(scriptPath)) throw Error('public/script.js 파일을 찾을 수 없습니다.');

    const originalScript = fs.readFileSync(scriptPath, 'utf8');
    const eol = originalScript.includes('\r\n') ? '\r\n' : '\n';
    const { start, end, fn: initialFn } = getCardSlice(originalScript);
    const cardAlready = initialFn.includes(CARD_MARKER);
    let nextScript = originalScript;

    if (!cardAlready) {
        const expected = [CARD_ANCHOR, ...CARD_FIELDS.map(k => `chat_metadata.${k} ||`)];
        if (expected.some(s => initialFn.split(s).length !== 2)) {
            throw Error('캐시트 처리 코드가 달라 패치를 적용할 수 없습니다. 위브키트를 업데이트해 주세요.');
        }
        let fn = initialFn.replace(
            CARD_ANCHOR,
            `const sourceCard = characters[currentChid];${eol}    ${CARD_MARKER}${eol}    const slot = !selected_group && sourceCard && globalThis.weaveKitCardFields?.(sourceCard);${eol}    const character = slot ? { ...sourceCard, ...slot, data: { ...sourceCard.data, ...slot } } : sourceCard;`,
        );
        for (const k of CARD_FIELDS) {
            fn = fn.replace(`chat_metadata.${k} ||`, `(!slot && chat_metadata.${k}) ||`);
        }
        nextScript = originalScript.slice(0, start) + fn + originalScript.slice(end);
    }

    const worldPath = path.join(root, 'public/scripts/world-info.js');
    if (!fs.existsSync(worldPath)) throw Error('public/scripts/world-info.js 파일을 찾을 수 없습니다.');

    const originalWorld = fs.readFileSync(worldPath, 'utf8');
    let nextWorld = originalWorld;
    for (const [fnName, title] of Object.entries(WORLD_ACTIONS)) {
        const fnStart = nextWorld.indexOf(`async function ${fnName}(`);
        if (fnStart < 0) continue;
        const fnEnd = nextWorld.search(/\r?\n    \}/, fnStart);
        if (fnEnd < 0) continue;
        const actualEnd = nextWorld.indexOf('\n    }', fnStart);
        const sliceEnd = actualEnd >= 0 ? actualEnd : fnEnd;
        const body = nextWorld.slice(fnStart, sliceEnd);
        if (body.includes('weaveKitWorldFileWarning')) continue;
        const updated = body.replace(
            /toastr\.warning\((?:'Valid World Info file name is required'|t`Valid World Info file name is required`)\);/,
            line => `if (!globalThis.weaveKitWorldFileWarning?.(file, '${title}')) ${line}`,
        );
        nextWorld = nextWorld.slice(0, fnStart) + updated + nextWorld.slice(sliceEnd);
    }

    if (!nextWorld.includes(TIMED_PROVIDER + TIMED_LOOKUP)) {
        if (nextWorld.split(TIMED_LOOKUP).length !== 2) {
            throw Error('월드 인포 지속 효과 조회 코드가 달라 패치를 적용할 수 없습니다. 위브키트를 업데이트해 주세요.');
        }
        nextWorld = nextWorld.replace(TIMED_LOOKUP, TIMED_PROVIDER + TIMED_LOOKUP);
    }

    if (nextScript !== originalScript) writeAtomic(scriptPath, nextScript);
    if (nextWorld !== originalWorld) writeAtomic(worldPath, nextWorld);

    return {
        script: cardAlready ? 'already' : 'applied',
        world: nextWorld === originalWorld ? 'already' : 'applied',
    };
}

/**
 * 실리태번 업데이트를 위해 본체에서 위브키트 패치 코드만 제거(원복)합니다.
 */
export function removeCorePatch(root) {
    const scriptPath = path.join(root, 'public/script.js');
    let scriptChanged = false;
    if (fs.existsSync(scriptPath)) {
        const originalScript = fs.readFileSync(scriptPath, 'utf8');
        if (originalScript.includes(CARD_MARKER)) {
            const { start, end, fn: initialFn } = getCardSlice(originalScript);
            const blockPattern = /const sourceCard = characters\[currentChid\];\r?\n[ \t]*\/\* Weave Kit read-only prompt view \*\/\r?\n[ \t]*const slot = !selected_group && sourceCard && globalThis\.weaveKitCardFields\?\.\(sourceCard\);\r?\n[ \t]*const character = slot \? \{ \.\.\.sourceCard, \.\.\.slot, data: \{ \.\.\.sourceCard\.data, \.\.\.slot \} \} : sourceCard;/;
            if (!blockPattern.test(initialFn)) {
                throw Error('public/script.js의 위브키트 패치 형식이 달라 자동으로 해제할 수 없습니다.');
            }
            let fn = initialFn.replace(blockPattern, CARD_ANCHOR);
            for (const k of CARD_FIELDS) {
                fn = fn.replace(`(!slot && chat_metadata.${k}) ||`, `chat_metadata.${k} ||`);
            }
            const nextScript = originalScript.slice(0, start) + fn + originalScript.slice(end);
            if (nextScript !== originalScript) {
                writeAtomic(scriptPath, nextScript);
                scriptChanged = true;
            }
        }
    }

    const worldPath = path.join(root, 'public/scripts/world-info.js');
    let worldChanged = false;
    if (fs.existsSync(worldPath)) {
        const originalWorld = fs.readFileSync(worldPath, 'utf8');
        let nextWorld = originalWorld;
        for (const title of Object.values(WORLD_ACTIONS)) {
            nextWorld = nextWorld.replaceAll(`if (!globalThis.weaveKitWorldFileWarning?.(file, '${title}')) `, '');
        }
        nextWorld = nextWorld.replaceAll(TIMED_PROVIDER, '');
        if (nextWorld !== originalWorld) {
            writeAtomic(worldPath, nextWorld);
            worldChanged = true;
        }
    }

    return {
        script: scriptChanged ? 'removed' : 'clean',
        world: worldChanged ? 'removed' : 'clean',
    };
}
