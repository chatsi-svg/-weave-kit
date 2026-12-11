// Present slot lore through the native browser APIs without creating world files.
export function createVirtualLore({names, settings, cache, source, persist, origin, fetch: nativeFetch}) {
    const known = new Set();
    let current;
    let metadata = {};
    let writeTail = Promise.resolve();

    function data() {
        return current ? {...structuredClone(metadata), entries: structuredClone(current.entries)} : null;
    }

    function sync() {
        const next = source();
        const worlds = names();
        const config = settings();
        if (!Array.isArray(worlds) || !config) return;
        for (const name of known) {
            let index;
            while ((index = worlds.indexOf(name)) >= 0) worlds.splice(index, 1);
            cache.delete(name);
        }
        for (const link of config.charLore || []) {
            link.extraBooks = (link.extraBooks || []).filter(name => !known.has(name));
        }
        if (current?.name !== next?.name) metadata = structuredClone(next?.metadata || {});
        current = next;
        if (!current) return;
        known.add(current.name);
        worlds.push(current.name);
        config.charLore ||= [];
        let link = config.charLore.find(item => item.name === current.character);
        if (!link) config.charLore.push(link = {name: current.character, extraBooks: []});
        link.extraBooks.push(current.name);
        // Settings may be compressed before fetch. Keep transient links out of
        // JSON at serialization time, while native readers still see the array.
        Object.defineProperty(link.extraBooks, 'toJSON', {
            value() { return this.filter(name => !known.has(name)); }, configurable: true,
        });
        cache.set(current.name, data());
    }

    function cleanSettings(body) {
        const config = body?.world_info_settings?.world_info || body?.world_info;
        if (Array.isArray(config?.charLore)) {
            for (const link of config.charLore) link.extraBooks = (link.extraBooks || []).filter(name => !known.has(name));
        }
        if (Array.isArray(config?.globalSelect)) config.globalSelect = config.globalSelect.filter(name => !known.has(name));
        return body;
    }

    const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers: {'Content-Type': 'application/json'}});
    async function fetch(input, init) {
        const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, origin);
        if (url.origin !== origin) return nativeFetch(input, init);
        const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        if (method !== 'POST') return nativeFetch(input, init);
        const routes = ['/api/worldinfo/get', '/api/worldinfo/list', '/api/worldinfo/edit', '/api/worldinfo/delete', '/api/settings/save', '/api/settings/get'];
        if (!routes.includes(url.pathname)) return nativeFetch(input, init);
        let body;
        try {
            body = JSON.parse(init?.body ?? (input instanceof Request ? await input.clone().text() : '{}'));
        } catch { return nativeFetch(input, init); }
        sync();
        if (url.pathname === '/api/worldinfo/list') {
            const response = await nativeFetch(input, init);
            if (!response.ok || !current) return response;
            const result = await response.clone().json();
            if (!current || !Array.isArray(result)) return response;
            return json([...result, {file_id: current.name, name: current.name, extensions: data().extensions || {}}]);
        }
        if (url.pathname === '/api/settings/save') {
            const request = new Request(input instanceof Request ? input : url, init);
            return nativeFetch(new Request(request, {body: JSON.stringify(cleanSettings(body))}));
        }
        if (url.pathname === '/api/settings/get') {
            const response = await nativeFetch(input, init);
            if (!response.ok || !current) return response;
            const result = await response.clone().json();
            if (!current) return response;
            result.world_names = [...new Set([...(result.world_names || []), current.name])];
            return json(result);
        }
        if (!known.has(body.name)) return nativeFetch(input, init);
        if (body.name !== current?.name) return json({error: '현재 채팅에 연결된 위브키트 슬롯이 없습니다.'}, 404);
        if (url.pathname === '/api/worldinfo/get') return json(data());
        if (url.pathname === '/api/worldinfo/delete') return json({error: '위브키트에서 슬롯을 삭제해 주세요.'}, 409);
        if (!body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return json({error: '잘못된 로어북 설정'}, 400);
        if (JSON.stringify(body.data.entries) !== JSON.stringify(current.entries)) {
            return json({error: '분리 정보 본문은 위브키트에서 편집해 주세요.'}, 409);
        }
        const target = current;
        const next = structuredClone(body.data);
        delete next.entries;
        const task = writeTail.catch(() => {}).then(() => persist(target.avatar, next));
        writeTail = task;
        try {
            await task;
            target.metadata = next;
            if (current?.name === target.name) { metadata = next; cache.set(target.name, data()); }
            return json({ok: true});
        } catch { return json({error: '위브키트 로어북 설정을 저장하지 못했습니다.'}, 500); }
    }

    function hideNativeOptions(document) {
        for (const option of document.querySelectorAll('#world_info option, #world_editor_select option, #character_world option, .character_world_info_selector option, .character_extra_world_info_selector option')) {
            if (known.has(option.textContent.trim())) option.remove();
        }
    }

    return {sync, fetch, hideNativeOptions, isVirtual: name => known.has(name), book: () => current?.name};
}
