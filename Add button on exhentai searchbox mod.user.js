// ==UserScript==
// @name         Add button on exhentai searchbox mod
// @namespace    local.exhentai-searchbox-mod
// @description  Add your favorite keywords/tags to the search box, with settings import and export
// @license      MIT
// @version      1.0
// @match        https://exhentai.org/*
// @run-at       document-end
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    // Stored by the userscript manager: [{key: name, value: search term, color}]
    const LIST_KEY = 'search_tag_config';

    // Tags saved by earlier versions in the site's local storage. Throws on damaged data.
    function readSiteData() {
        const read = key => {
            const data = JSON.parse(window.localStorage.getItem(key));
            if (data !== null && !Array.isArray(data)) {
                throw new Error(`Saved "${key}" data is not a list`);
            }
            return data;
        };
        return read(LIST_KEY) ||
            (read('config') || []).map(([value, key]) => ({ key, value, color: '' }));
    }

    function loadList() {
        let list = GM_getValue(LIST_KEY, null);
        if (list === null) {
            // First run: copy the old data once. The original is left untouched.
            list = readSiteData();
            GM_setValue(LIST_KEY, list);
        }
        return list;
    }

    function saveList(list) {
        GM_setValue(LIST_KEY, list);
        render();
    }

    // An entry with the same search term is updated, not duplicated.
    function merge(list, incoming) {
        const byValue = new Map(list.map(e => [e.value, e]));
        for (const entry of incoming) {
            byValue.set(entry.value, { ...byValue.get(entry.value), ...entry });
        }
        return [...byValue.values()];
    }

    function guard(action) {
        try {
            action();
        } catch (error) {
            alert(`Error: ${error.message}`);
        }
    }

    function makeButton(label, onClick) {
        const button = document.createElement('input');
        button.type = 'button';
        button.value = label;
        button.onclick = () => guard(onClick);
        return button;
    }

    function searchInput() {
        return document.querySelector('#searchbox input[name="f_search"]');
    }

    // Adds the term and searches, or removes it if it is already in the box.
    function toggleTerm(term) {
        const box = searchInput();
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Whole terms only, so "male:x$" does not match inside "female:x$".
        const whole = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`);
        if (whole.test(box.value)) {
            box.value = box.value.replace(whole, '').trim();
            return;
        }
        box.value = `${box.value} ${term}`.trim();
        const submit = box.parentElement.querySelector('input[type="submit"]');
        if (submit) submit.click();
        else box.form.submit();
    }

    function addTag() {
        const input = prompt('tag#name or tag, e.g. language:english$#English or language:english$', '');
        if (!input) return;
        const hash = input.indexOf('#');
        const value = (hash === -1 ? input : input.slice(0, hash)).trim();
        if (!value) return;
        let name = hash === -1 ? '' : input.slice(hash + 1).trim();
        if (!name) name = (prompt('Name', '') || '').trim();
        if (!name) return;
        const list = loadList();
        const isNew = !list.some(e => e.value === value);
        saveList(merge(list, [{ key: name, value, ...(isNew ? { color: '' } : {}) }]));
    }

    function deleteTag(entry) {
        if (!confirm(`Delete [${entry.key}]?`)) return;
        saveList(loadList().filter(e => !(e.value === entry.value && e.key === entry.key)));
    }

    // Gradient made from the color picker value (#rrggbb).
    function pickedBackground() {
        const hex = document.getElementById('color_panel').value;
        const light = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        const dark = light.map(c => Math.max(c - 32, 0));
        return `radial-gradient(rgb(${dark.join(',')}), rgb(${light.join(',')}))`;
    }

    // Drop a tag on a tag to swap them; drop the "+" box on a tag to color it.
    function dropOnTag(event, targetValue) {
        event.preventDefault();
        const source = event.dataTransfer.getData('text/plain');
        const list = loadList();
        const target = list.findIndex(e => e.value === targetValue);
        if (target === -1) return;
        if (source === 'color') {
            list[target].color = pickedBackground();
        } else if (source.startsWith('tag:')) {
            const from = list.findIndex(e => e.value === source.slice(4));
            if (from === -1) return;
            [list[from], list[target]] = [list[target], list[from]];
        } else {
            return;
        }
        saveList(list);
    }

    function makeDraggable(element, data) {
        element.draggable = true;
        element.ondragstart = e => e.dataTransfer.setData('text/plain', data);
    }

    // Draws the saved tag buttons; does nothing on pages without a search box.
    function render() {
        const container = document.getElementById('tag-buttons');
        if (!container) return;
        container.replaceChildren(...loadList().map(entry => {
            const button = makeButton(entry.key, () => toggleTerm(entry.value));
            button.title = entry.value;
            if (entry.color) button.style.background = entry.color;
            button.oncontextmenu = event => {
                event.preventDefault();
                guard(() => deleteTag(entry));
            };
            makeDraggable(button, `tag:${entry.value}`);
            button.ondragover = event => event.preventDefault();
            button.ondrop = event => guard(() => dropOnTag(event, entry.value));
            return button;
        }));
    }

    function exportSettings() {
        const json = JSON.stringify({ version: 1, tags: loadList() }, null, 2);
        const url = URL.createObjectURL(new Blob([json], { type: 'application/octet-stream' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'settings.info';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function parseSettings(text) {
        const data = JSON.parse(text);
        const tags = data && data.tags;
        const valid = Array.isArray(tags) && tags.every(
            e => e && typeof e.key === 'string' && typeof e.value === 'string');
        if (!valid) throw new Error('This is not a tag settings file');
        return tags.map(e => ({ ...e, color: typeof e.color === 'string' ? e.color : '' }));
    }

    function importSettings(replace) {
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.onchange = async () => {
            try {
                const tags = parseSettings(await picker.files[0].text());
                if (replace && !confirm(`Replace all saved tags with ${tags.length} from this file?`)) return;
                saveList(merge(replace ? [] : loadList(), tags));
                alert('Import complete.');
            } catch (error) {
                alert(`Import failed: ${error.message}`);
            }
        };
        picker.click();
    }

    // Browsers only open a file picker after a click on the page, hence this panel.
    function showPanel(items) {
        document.getElementById('tag-menu-panel')?.remove();
        const panel = document.createElement('div');
        panel.id = 'tag-menu-panel';
        panel.style.cssText = 'position:fixed;top:20px;right:20px;z-index:99999;padding:12px;' +
            'display:flex;flex-direction:column;gap:8px;background:#34353b;color:#f1f1f1;border:1px solid #888';
        for (const [label, action] of [...items, ['Close', () => {}]]) {
            panel.appendChild(makeButton(label, () => {
                panel.remove();
                action();
            }));
        }
        document.body.appendChild(panel);
    }

    const importMerge = ['Import settings (merge)', () => importSettings(false)];
    const importReplace = ['Import settings (replace)', () => importSettings(true)];

    GM_registerMenuCommand('Export settings', () => guard(exportSettings));
    for (const item of [importMerge, importReplace]) {
        GM_registerMenuCommand(item[0], () => guard(() => showPanel([item])));
    }

    function addControls() {
        const box = searchInput();
        if (!box) return;
        const row = box.parentElement;
        box.style.width = '519px';

        const controls = document.createElement('div');
        controls.style.display = 'inline';
        const plus = makeButton('+', addTag);
        plus.id = 'operation_button';
        plus.title = 'Add tag. Right-click to pick a color, then drag onto a tag.';
        const color = document.createElement('input');
        color.type = 'color';
        color.id = 'color_panel';
        color.hidden = true;
        color.onchange = () => { plus.style.background = pickedBackground(); };
        plus.oncontextmenu = event => {
            event.preventDefault();
            color.click();
        };
        const cog = makeButton('\u2699', () => showPanel(
            [['Export settings', exportSettings], importMerge, importReplace]));
        cog.title = 'Settings';
        makeDraggable(controls, 'color');
        controls.append(plus, cog, color);

        const tags = document.createElement('p');
        tags.id = 'tag-buttons';
        row.append(controls, tags);
        render();
    }

    guard(addControls);
})();
