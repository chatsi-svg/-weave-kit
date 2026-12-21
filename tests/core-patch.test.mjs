import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applyCorePatch, getPatchStatus, removeCorePatch } from '../plugins/weave-kit/core-patch.mjs';

function makeFixtures(eol) {
    const script = [
        'export function getCharacterCardFieldsLazy({ chid = undefined } = {}) {',
        '    const currentChid = chid ?? this_chid;',
        '    const character = characters[currentChid];',
        '    const resolvers = {',
        '        system: () => {',
        "            const systemPrompt = chat_metadata.system_prompt || character.data?.system_prompt || '';",
        '            return systemPrompt;',
        '        },',
        '        scenario: () => {',
        "            const scenarioText = chat_metadata.scenario || character.scenario || '';",
        '            return scenarioText;',
        '        },',
        '        mesExamples: () => {',
        "            const exampleDialog = chat_metadata.mes_example || character.mes_example || '';",
        '            return exampleDialog;',
        '        },',
        '    };',
        '    return createLazyFields(resolvers);',
        '}',
    ].join(eol);

    const world = [
        'function registerWorldInfoSlashCommands() {',
        '    async function getEntriesFromFile(file) {',
        '        if (!file) {',
        '            toastr.warning(t`Valid World Info file name is required`);',
        "            return '';",
        '        }',
        '    }',
        '    async function createEntryCallback() {',
        '        if (!data) {',
        "            toastr.warning('Valid World Info file name is required');",
        "            return '';",
        '        }',
        '    }',
        '    async function setEntryFieldCallback() {',
        '        if (!data) {',
        "            toastr.warning('Valid World Info file name is required');",
        "            return '';",
        '        }',
        '    }',
        '    async function getTimedEffectCallback() {',
        "        const entries = await getEntriesFromFile(file, { args, unnamed: { uid }, callbackName: 'getTimedEffectCallback' });",
        '        return entries;',
        '    }',
        '}',
    ].join(eol);

    return { script, world };
}

function createTempServer(eol) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'weave-core-patch-'));
    const { script, world } = makeFixtures(eol);
    fs.mkdirSync(path.join(root, 'public/scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'public/script.js'), script, 'utf8');
    fs.writeFileSync(path.join(root, 'public/scripts/world-info.js'), world, 'utf8');
    return { root, script, world };
}

for (const eol of ['\n', '\r\n']) {
    const label = eol === '\r\n' ? 'CRLF' : 'LF';
    test(`applyCorePatch and removeCorePatch round-trip preserves exact bytes (${label})`, () => {
        const { root, script, world } = createTempServer(eol);
        try {
            assert.equal(getPatchStatus(root).patched, false);

            const first = applyCorePatch(root);
            assert.deepEqual(first, { script: 'applied', world: 'applied' });
            assert.equal(getPatchStatus(root).fullyPatched, true);

            // 중복 적용 시에도 안전하게 already를 반환해야 함
            const second = applyCorePatch(root);
            assert.deepEqual(second, { script: 'already', world: 'already' });

            const removed = removeCorePatch(root);
            assert.deepEqual(removed, { script: 'removed', world: 'removed' });
            assert.equal(getPatchStatus(root).patched, false);

            assert.equal(fs.readFileSync(path.join(root, 'public/script.js'), 'utf8'), script);
            assert.equal(fs.readFileSync(path.join(root, 'public/scripts/world-info.js'), 'utf8'), world);

            // 이미 순정 상태일 때 다시 제거해도 안전해야 함
            assert.deepEqual(removeCorePatch(root), { script: 'clean', world: 'clean' });
        } finally {
            fs.rmSync(root, { recursive: true, force: true });
        }
    });
}

test('applyCorePatch throws without modifying files when upstream signatures change', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'weave-core-patch-bad-'));
    const badScript = 'export function unrelated() { return 1; }';
    try {
        fs.mkdirSync(path.join(root, 'public/scripts'), { recursive: true });
        fs.writeFileSync(path.join(root, 'public/script.js'), badScript, 'utf8');
        fs.writeFileSync(path.join(root, 'public/scripts/world-info.js'), '', 'utf8');
        assert.throws(() => applyCorePatch(root), /지원하지 않는 캐시트 처리 버전/);
        assert.equal(fs.readFileSync(path.join(root, 'public/script.js'), 'utf8'), badScript);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
