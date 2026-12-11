import test from 'node:test';
import assert from 'node:assert/strict';
import {createVirtualLore} from '../virtual-lore.js';

function setup() {
    const names = ['기존 책'];
    const settings = {charLore: [{name: 'A', extraBooks: ['기존 책']}]};
    const cache = new Map();
    let active = {name: '위브키트_A_2026-12-11_12345678', avatar: 'A.png', character: 'A',
        metadata: {}, entries: {0: {uid: 0, content: '분리한 성격', world: '위브키트_A_2026-12-11_12345678'}}};
    const calls = [], saved = [];
    const bridge = createVirtualLore({names: () => names, cache,
        source: () => active, origin: 'http://localhost:8000',
        persist: async (avatar, metadata) => saved.push({avatar, metadata}),
        fetch: async (input, init) => {calls.push({input, init}); return Response.json(String(input).endsWith('/api/worldinfo/list') ? [{file_id: '기존 책'}] : {world_names: ['기존 책']});},
    });
    const post = (route, body) => bridge.fetch(route, {method: 'POST', body: JSON.stringify(body)});
    return {bridge, names, settings, cache, calls, saved, post, active,
        setActive(value) {active = value;}};
}

test('separated lore is available to choose without automatically connecting a character book', async () => {
    const f = setup(); f.bridge.sync();
    assert.deepEqual(f.names, ['기존 책', f.active.name]);
    assert.deepEqual([...f.settings.charLore[0].extraBooks], ['기존 책']);
    const book = await (await f.post('/api/worldinfo/get', {name: f.active.name})).json();
    assert.equal(book.entries[0].content, '분리한 성격');
    assert.deepEqual(book, f.cache.get(f.active.name));
    assert.deepEqual(JSON.parse(JSON.stringify(f.settings)).charLore[0].extraBooks, ['기존 책']);
    assert.deepEqual(structuredClone(f.settings).charLore[0].extraBooks, ['기존 책']);
    assert.deepEqual((await (await f.post('/api/settings/get', {})).json()).world_names, f.names);
    assert.equal((await (await f.post('/api/worldinfo/list', {})).json()).at(-1).file_id, f.active.name);
});

test('slot switch replaces contents and OFF removes cache and native membership', async () => {
    const f = setup(); f.bridge.sync();
    f.active.entries[0].content = '다른 슬롯의 성격'; f.bridge.sync();
    assert.equal(f.cache.get(f.active.name).entries[0].content, '다른 슬롯의 성격');
    assert.equal(f.names.filter(name => name === f.active.name).length, 1);
    f.setActive(undefined); f.bridge.sync();
    assert.deepEqual(f.names, ['기존 책']);
    assert.deepEqual(f.settings.charLore[0].extraBooks, ['기존 책']);
    assert.equal(f.cache.has(f.active.name), false);
    assert.equal((await f.post('/api/worldinfo/get', {name: f.active.name})).status, 404);
});

test('metadata writes persist independently and entry edits cannot overwrite slot content', async () => {
    const f = setup(); f.bridge.sync();
    const book = {...f.cache.get(f.active.name), stlo: {budget: 500}};
    assert.equal((await f.post('/api/worldinfo/edit', {name: f.active.name, data: book})).status, 200);
    assert.equal(f.saved[0].avatar, 'A.png');
    assert.deepEqual(f.saved[0].metadata, {stlo: {budget: 500}});
    f.bridge.sync();
    assert.deepEqual(f.cache.get(f.active.name).stlo, {budget: 500});
    book.entries = {0: {uid: 0, content: '다른 확장에서 본문 수정'}};
    assert.equal((await f.post('/api/worldinfo/edit', {name: f.active.name, data: book})).status, 409);
    assert.equal((await f.post('/api/worldinfo/delete', {name: f.active.name})).status, 409);
});

test('unrelated world requests and other origins retain the normal fetch path', async () => {
    const f = setup(); f.bridge.sync();
    await f.post('/api/worldinfo/get', {name: '기존 책'});
    await f.post('https://example.com/api/worldinfo/get', {name: f.active.name});
    assert.equal(f.calls.length, 2);
});

test('explicit external selections survive sync and ordinary settings saves', async () => {
    const f = setup(); f.bridge.sync();
    const request = new Request('http://localhost:8000/api/worldinfo/get', {method: 'POST', body: JSON.stringify({name: f.active.name})});
    assert.equal((await (await f.bridge.fetch(request)).json()).entries[0].content, '분리한 성격');
    f.settings.charLore[0].extraBooks.push(f.active.name);
    f.bridge.sync();
    assert.ok(f.settings.charLore[0].extraBooks.includes(f.active.name));
    await f.post('/api/settings/save', {world_info_settings: {world_info: {charLore: [{name: 'A', extraBooks: ['기존 책', f.active.name]}]}}});
    const saved = JSON.parse(f.calls.at(-1).init.body);
    assert.deepEqual(saved.world_info_settings.world_info.charLore[0].extraBooks, ['기존 책', f.active.name]);
    f.settings.charLore[0].extraBooks.pop();
    f.bridge.sync();
    assert.deepEqual(f.settings.charLore[0].extraBooks, ['기존 책']);
});

test('hides generated books only in native editor selectors', () => {
    const f = setup(); f.bridge.sync();
    let removed = false;
    const document = {querySelectorAll(selector) {
        assert.ok(selector.includes('#world_editor_select option'));
        assert.ok(!selector.includes('stlo'));
        return [{textContent: f.active.name, remove() {removed = true;}},
            {textContent: '기존 책', remove() {throw Error('기존 로어북 삭제');}}];
    }};
    f.bridge.hideNativeOptions(document);
    assert.equal(removed, true);
});
