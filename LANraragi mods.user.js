// ==UserScript==
// @name         LANraragi mods
// @namespace    local.lanraragi-mods
// @description  Saved search buttons, plus the number and order of categories on the bar
// @license      MIT
// @version      1.0
// @include      http://192.168.100.105:5555/*
// @run-at       document-end
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @noframes
// ==/UserScript==

// Saved search buttons
(function () {
    'use strict';

    // Stored by the userscript manager: [{key: name, value: search term, color}]
    const LIST_KEY = 'search_tag_config';

    function loadList() {
        return GM_getValue(LIST_KEY, []);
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
        return document.querySelector('input#search-input.stdinput');
    }

    const splitTerms = text => text.split(',').map(t => t.trim()).filter(Boolean);

    // Adds the term and searches, or removes it if it is already in the box.
    function toggleTerm(term) {
        const box = searchInput();
        const current = splitTerms(box.value);
        const wanted = splitTerms(term);
        if (wanted.every(t => current.includes(t))) {
            box.value = current.filter(t => !wanted.includes(t)).join(', ');
            return;
        }
        box.value = [...current, ...wanted.filter(t => !current.includes(t))].join(', ');
        const apply = document.getElementById('apply-search');
        if (apply) {
            apply.click();
            return;
        }
        for (const type of ['keydown', 'keypress', 'keyup']) {
            box.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        }
    }

    // Gradient made from a color picker value (#rrggbb).
    function gradient(hex) {
        const light = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        const dark = light.map(c => Math.max(c - 32, 0));
        return `radial-gradient(rgb(${dark.join(',')}), rgb(${light.join(',')}))`;
    }

    // Picker value for a saved background (the last color in it).
    function pickerValue(background) {
        const rgb = [...background.matchAll(/rgb\((\d+),\s*(\d+),\s*(\d+)/g)].pop();
        if (rgb) return '#' + rgb.slice(1).map(c => Number(c).toString(16).padStart(2, '0')).join('');
        return /^#[0-9a-f]{6}$/i.test(background) ? background : '#5c0d12';
    }

    // Name, search term and color fields for one entry.
    function entryFields(entry) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center';
        const textField = (placeholder, value) => {
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = placeholder;
            input.value = value;
            row.appendChild(input);
            return input;
        };
        const name = textField('Name', entry.key);
        const term = textField('Search term, e.g. artist:wada rco$', entry.value);
        term.size = 36;

        const label = document.createElement('label');
        const useColor = document.createElement('input');
        useColor.type = 'checkbox';
        useColor.checked = Boolean(entry.color);
        const color = document.createElement('input');
        color.type = 'color';
        color.value = pickerValue(entry.color);
        let picked = false;
        color.oninput = () => {
            picked = true;
            useColor.checked = true;
        };
        label.append(useColor, ' Color ', color);
        row.appendChild(label);

        const read = () => ({
            ...entry,
            key: name.value.trim(),
            value: term.value.trim(),
            // An unchanged color is kept exactly as saved.
            color: !useColor.checked ? '' : (!picked && entry.color) || gradient(color.value),
        });
        return { row, read };
    }

    // A form with Save and Cancel. It stays open if onSave returns false.
    function showDialog(title, rows, onSave) {
        document.getElementById('tag-dialog')?.remove();
        const form = document.createElement('form');
        form.id = 'tag-dialog';
        form.style.cssText = 'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:99999;' +
            'box-sizing:border-box;width:min(720px,95vw);max-height:85vh;overflow:auto;padding:12px;' +
            'display:flex;flex-direction:column;gap:8px;background:#34353b;color:#f1f1f1;border:1px solid #888';
        const save = document.createElement('input');
        save.type = 'submit';
        save.value = 'Save';
        const actions = document.createElement('div');
        actions.append(save, ' ', makeButton('Cancel', () => form.remove()));
        form.append(title, ...rows, actions);
        form.onsubmit = event => {
            event.preventDefault();
            guard(() => {
                if (onSave() !== false) form.remove();
            });
        };
        document.body.appendChild(form);
    }

    function isComplete(entry) {
        if (entry.key && entry.value) return true;
        alert('Every entry needs a name and a search term.');
        return false;
    }

    function addTag() {
        const fields = entryFields({ key: '', value: splitTerms(searchInput()?.value || '').join(', '), color: '' });
        showDialog('Add entry', [fields.row], () => {
            const entry = fields.read();
            if (!isComplete(entry)) return false;
            const list = loadList();
            if (list.some(e => e.value === entry.value) &&
                !confirm(`${entry.value} is already saved. Update it?`)) return false;
            saveList(merge(list, [entry]));
        });
    }

    function editEntries() {
        const makeRow = entry => {
            const item = entryFields(entry);
            item.row.appendChild(makeButton('Delete', () => {
                item.removed = true;
                item.row.remove();
            }));
            return item;
        };
        const fields = loadList().map(makeRow);
        const add = makeButton('Add', () => {
            const item = makeRow({ key: '', value: '', color: '' });
            fields.push(item);
            add.before(item.row);
        });
        add.style.alignSelf = 'flex-start';
        showDialog('Edit entries (changes apply when you press Save)', [...fields.map(f => f.row), add], () => {
            const list = fields.filter(f => !f.removed).map(f => f.read())
                .filter(e => e.key || e.value); // rows left empty are ignored
            if (!list.every(isComplete)) return false;
            const twice = list.find((e, i) => list.findIndex(o => o.value === e.value) !== i);
            if (twice) {
                alert(`Two entries use ${twice.value}. Change or delete one.`);
                return false;
            }
            saveList(list);
        });
    }

    function deleteTag(entry) {
        if (!confirm(`Delete [${entry.key}]?`)) return;
        saveList(loadList().filter(e => !(e.value === entry.value && e.key === entry.key)));
    }

    function pickedBackground() {
        return gradient(document.getElementById('color_panel').value);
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
        const json = JSON.stringify({
            version: 1,
            tags: loadList(),
            categories: {
                limit: GM_getValue('visibleCategories', 0),
                order: GM_getValue('categoryOrder', []),
            },
        }, null, 2);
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
        return {
            tags: tags.map(e => ({ ...e, color: typeof e.color === 'string' ? e.color : '' })),
            categories: data.categories, // missing in files from the older script
        };
    }

    function importSettings(replace) {
        const picker = document.createElement('input');
        picker.type = 'file';
        picker.onchange = async () => {
            try {
                const { tags, categories } = parseSettings(await picker.files[0].text());
                if (replace && !confirm(`Replace all saved tags with ${tags.length} from this file?`)) return;
                saveList(merge(replace ? [] : loadList(), tags));
                if (Number.isInteger(categories?.limit) && categories.limit >= 0) {
                    GM_setValue('visibleCategories', categories.limit);
                }
                if (Array.isArray(categories?.order)) GM_setValue('categoryOrder', categories.order);
                alert('Import complete.');
                if (categories) location.reload();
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

    function registerMenu() {
        GM_registerMenuCommand('Edit entries', () => guard(editEntries));
        GM_registerMenuCommand('Export settings', () => guard(exportSettings));
        for (const item of [importMerge, importReplace]) {
            GM_registerMenuCommand(item[0], () => guard(() => showPanel([item])));
        }
    }

    function addControls() {
        const box = searchInput();
        if (!box) return;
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
            [['Edit entries', editEntries], ['Export settings', exportSettings], importMerge, importReplace]));
        cog.title = 'Settings';
        makeDraggable(controls, 'color');
        controls.append(plus, cog, color);

        const tags = document.createElement('div');
        tags.id = 'tag-buttons';
        const anchor = document.getElementById('clear-search') ||
            document.getElementById('apply-search') || box;
        anchor.after(controls, tags);
        registerMenu();
        render();
    }

    guard(addControls);
})();

// Category bar
(function () {
    'use strict';

    const container = document.getElementById('category-container');
    // Only the library page has the search box next to the category bar.
    if (!container || !document.getElementById('search-input')) return;

    const LIMIT_KEY = 'visibleCategories'; // 0 means no limit
    const ORDER_KEY = 'categoryOrder';     // category ids; empty means the site's order

    // Every button except the two built-in filters, whatever classes this server version gives it.
    const BUTTONS = 'input[type="button"]:not(#NEW_ONLY):not(#UNTAGGED_ONLY)';

    // Reuse the page's own click handler, which differs between LANraragi versions.
    let clickCode = 'window.Index.toggleCategory(this)';

    // Every category on the bar and in the dropdown, as currently shown.
    function readCategories() {
        const buttons = container.querySelectorAll(BUTTONS);
        const options = container.querySelectorAll('#catdropdown option:not([disabled])');
        return [
            ...[...buttons].map(b => ({ id: b.id, label: b.value, selected: b.classList.contains('toggled') })),
            ...[...options].map(o => ({ id: o.id, label: o.textContent.trim(), selected: false })),
        ];
    }

    // Saved order first; categories not in it (new ones) keep their place at the end.
    function sortSaved(categories) {
        const order = GM_getValue(ORDER_KEY, []);
        const rank = c => (order.includes(c.id) ? order.indexOf(c.id) : order.length);
        return [...categories].sort((a, b) => rank(a) - rank(b));
    }

    function makeButton(id, label, selected) {
        const wrapper = document.createElement('div');
        wrapper.style.display = 'inline-block';
        wrapper.dataset.categoryBar = '';
        const button = document.createElement('input');
        button.type = 'button';
        button.id = id;
        button.value = label;
        button.className = 'favtag-btn category-context-menu' + (selected ? ' toggled' : '');
        // Set as an attribute so it runs in the page, where window.Index exists.
        button.setAttribute('onclick', clickCode);
        wrapper.appendChild(button);
        return wrapper;
    }

    // LANraragi shows 10 categories and puts the rest in a dropdown. Lay them out again.
    function rearrange() {
        if (container.querySelector('[data-category-bar]')) return; // already done
        const buttons = [...container.querySelectorAll(BUTTONS)];
        clickCode = buttons[0]?.getAttribute('onclick') || clickCode;
        const dropdown = container.querySelector('#catdropdown');
        const current = readCategories();
        const categories = sortSaved(current);
        const limit = GM_getValue(LIMIT_KEY, 0) || Infinity;
        // Nothing to change if the page already matches the limit.
        const unchanged = categories.every((c, i) => c.id === current[i].id);
        if (unchanged && buttons.length === Math.min(limit, categories.length)) return;

        buttons.forEach(b => {
            const wrapper = b.parentElement;
            b.remove();
            if (wrapper !== container && !wrapper.children.length) wrapper.remove();
        });
        dropdown?.remove();
        container.append(...categories.slice(0, limit)
            .map(c => makeButton(c.id, c.label, c.selected)));

        const rest = categories.slice(limit);
        if (!rest.length) return;
        const select = document.createElement('select');
        select.id = 'catdropdown';
        select.className = 'favtag-btn category-context-menu';
        select.dataset.categoryBar = '';
        const placeholder = new Option('...', '', true, true);
        placeholder.disabled = true;
        select.add(placeholder);
        for (const c of rest) {
            const option = new Option(c.label);
            option.id = c.id;
            select.add(option);
        }
        select.setAttribute('onchange', clickCode.replace('this', 'this.selectedOptions[0]'));
        container.appendChild(select);
    }

    GM_registerMenuCommand('Set number of visible categories', () => {
        const input = prompt('Categories to show as buttons (leave empty for all)',
            GM_getValue(LIMIT_KEY, 0) || '');
        if (input === null) return;
        const text = input.trim();
        if (text && !/^[1-9]\d*$/.test(text)) {
            alert('Enter a whole number above 0, or leave it empty.');
            return;
        }
        GM_setValue(LIMIT_KEY, Number(text));
        location.reload();
    });

    function showOrderPanel() {
        const categories = readCategories(); // already in the order on screen
        if (!categories.length) {
            alert('No categories to reorder yet.');
            return;
        }
        document.getElementById('category-order-panel')?.remove();
        const panel = document.createElement('div');
        panel.id = 'category-order-panel';
        panel.style.cssText = 'position:fixed;top:20px;right:20px;z-index:99999;max-height:85vh;overflow:auto;' +
            'padding:12px;background:#34353b;color:#f1f1f1;border:1px solid #888;text-align:left';
        const list = document.createElement('div');
        const button = (label, onClick) => {
            const element = document.createElement('input');
            element.type = 'button';
            element.value = label;
            element.onclick = onClick;
            return element;
        };
        let dragged = null;
        for (const category of categories) {
            const row = document.createElement('div');
            row.dataset.id = category.id;
            row.draggable = true;
            row.style.cssText = 'display:flex;gap:6px;align-items:center;cursor:move;margin:2px 0';
            const name = document.createElement('span');
            name.textContent = category.label;
            name.style.flex = '1';
            row.append(name,
                button('\u2191', () => row.previousElementSibling?.before(row)),
                button('\u2193', () => row.nextElementSibling?.after(row)));
            row.ondragstart = event => {
                dragged = row;
                event.dataTransfer.setData('text/plain', category.id);
            };
            row.ondragover = event => event.preventDefault();
            row.ondrop = event => {
                event.preventDefault();
                if (!dragged || dragged === row) return;
                const below = dragged.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING;
                row[below ? 'after' : 'before'](dragged);
            };
            row.ondragend = () => { dragged = null; };
            list.appendChild(row);
        }
        const save = order => {
            GM_setValue(ORDER_KEY, order);
            location.reload();
        };
        const actions = document.createElement('div');
        actions.style.marginTop = '8px';
        actions.append(
            button('Save', () => save([...list.children].map(row => row.dataset.id))),
            button('Reset to default', () => save([])),
            button('Cancel', () => panel.remove()));
        panel.append('Category order (drag or use the arrows)', list, actions);
        document.body.appendChild(panel);
    }

    GM_registerMenuCommand('Reorder categories', showOrderPanel);

    // The page fills the bar after loading, and again when categories change.
    new MutationObserver(rearrange).observe(container, { childList: true });
    rearrange();
})();
