// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {discoverLibreOffice} from './gtkDiscovery.js';
const unpack = v => v?.deepUnpack ? v.deepUnpack() : v;

export class GtkMenu {
    static async forWindow(window, cancel, appId) {
        const name = window.get_gtk_unique_bus_name?.();
        const path = window.get_gtk_menubar_object_path?.();
        if (name && path) return new GtkMenu(name, path, window);
        if (!/libreoffice/i.test(appId ?? '')) return null;
        const found = await discoverLibreOffice(window, cancel);
        return found ? new GtkMenu(found.name, found.path, window, found.base) : null;
    }
    constructor(name, path, window, base = null) {
        this.window = window;
        this.nextId = 1;
        this.stableIds = true;
        this.ids = new Map();
        this.model = Gio.DBusMenuModel.get(Gio.DBus.session, name, path);
        this.groups = new Map();
        for (const [prefix, path] of [
            ['app', base ?? window.get_gtk_application_object_path?.()],
            ['win', base ?? window.get_gtk_window_object_path?.()],
        ]) {
            if (path) this.groups.set(prefix, Gio.DBusActionGroup.get(Gio.DBus.session, name, path));
        }
        for (const group of this.groups.values()) group.list_actions();
        this.connections = [];
        this.commands = new Map();
        this.submenuActions = new Map();
        this.openActions = new Map();
        this.reportedSubmenus = new Set();
        this.callback = null;
        this.closed = false;
        this.watched = new Map();
    }
    suspend() {
        this.callback = null;
        for (const {group, key} of this.openActions.values()) {
            if (group.has_action(key) && group.get_action_state(key)?.get_type_string() === 'b')
                group.change_action_state(key, GLib.Variant.new_boolean(false));
        }
        this.openActions.clear();
    }
    watch(callback) {
        this.callback = callback;
        if (this.connections.length) return;
        for (const group of this.groups.values())
            for (const signal of ['action-added', 'action-removed', 'action-enabled-changed', 'action-state-changed'])
                this.connections.push([group, group.connect(signal, () => this.callback?.())]);
    }
    async initialLayout(cancel) {
        // GDBusMenuModel loads asynchronously, including linked submenus.
        for (let i = 0; i < 30; i++) {
            if (cancel.is_cancelled()) return [0, {}, []];
            const root = await this.layout();
            // Lazy submenus may remain empty until opened; do not wait for all of them.
            if (root[2].some(item => item[2]?.length) && this.commands.size > 0)
                return root;
            await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
                resolve(); return GLib.SOURCE_REMOVE;
            }));
        }
        return this.layout();
    }
    async layout() {
        if (this.closed) return [0, {}, []];
        this.commands.clear();
        this.submenuActions.clear();
        const visited = new Set();
        const activePaths = new Set();
        let remaining = 2500;
        this.loadingLinks = false;
        const visit = (model, depth, path = '', ancestors = new Set()) => {
            if (depth > 16 || remaining <= 0 || ancestors.has(model)) return [];
            const branch = new Set(ancestors);
            branch.add(model);
            if (model.get_n_items() === 0) this.loadingLinks = true;
            visited.add(model);
            if (!this.watched.has(model))
                this.watched.set(model, model.connect('items-changed', () => this.callback?.()));
            const result = [];
            for (let i = 0; i < model.get_n_items() && remaining-- > 0; i++) {
                const attr = key => model.get_item_attribute_value(i, key, null);
                const section = model.get_item_link(i, 'section');
                if (section) {
                    const children = visit(section, depth + 1, path + '/' + i + 's', branch);
                    if (children.length && result.length) {
                        const separatorPath = path + '/' + i + ':separator';
                        activePaths.add(separatorPath);
                        if (!this.ids.has(separatorPath)) this.ids.set(separatorPath, this.nextId++);
                        result.push([this.ids.get(separatorPath), {type: 'separator'}, []]);
                    }
                    result.push(...children);
                    continue;
                }
                const itemPath = path + '/' + i + ':' + JSON.stringify([unpack(attr('label')), unpack(attr('action')), unpack(attr('submenu-action')), attr('target')?.print(true)]);
                activePaths.add(itemPath);
                if (!this.ids.has(itemPath)) this.ids.set(itemPath, this.nextId++);
                const id = this.ids.get(itemPath);
                const props = {label: unpack(attr('label')) ?? ''};
                const submenu = model.get_item_link(i, 'submenu');
                const action = unpack(attr('action'));
                const target = attr('target');
                const accel = unpack(attr('accel'));
                if (typeof accel === 'string') props.accel = accel;
                if (submenu) {
                    props.submenu = true;
                    const name = unpack(attr('submenu-action'));
                    if (typeof name === 'string' && name.includes('.')) {
                        const dot = name.indexOf('.');
                        const group = this.groups.get(name.slice(0, dot));
                        if (group) this.submenuActions.set(id, {group, key: name.slice(dot + 1), name});
                    }
                } else if (typeof action === 'string' && action.includes('.')) {
                    const dot = action.indexOf('.');
                    const group = this.groups.get(action.slice(0, dot));
                    const key = action.slice(dot + 1);
                    props.enabled = !!group?.has_action(key) && group.get_action_enabled(key);
                    if (props.enabled) this.commands.set(id, {group, key, target});
                    const state = group?.has_action(key) ? group.get_action_state(key) : null;
                    if (state && target) {
                        props['toggle-type'] = 'radio';
                        props['toggle-state'] = state.equal(target) ? 1 : 0;
                    } else if (state?.get_type_string() === 'b') {
                        props['toggle-type'] = 'checkmark';
                        props['toggle-state'] = state.get_boolean() ? 1 : 0;
                    }
                } else if (!submenu) props.enabled = false;
                result.push([id, props, submenu ? visit(submenu, depth + 1, itemPath, branch) : []]);
            }
            return result;
        };
        const children = visit(this.model, 0);
        for (const [model, signal] of this.watched) {
            if (!visited.has(model)) {
                model.disconnect(signal);
                this.watched.delete(model);
            }
        }
        for (const path of this.ids.keys()) if (!activePaths.has(path)) this.ids.delete(path);
        return [0, {}, children];
    }
    setSubmenuOpen(id, open) {
        const entry = this.submenuActions.get(id);
        if (this.closed || (open && global.display.focus_window !== this.window)) return;
        if (!entry) {
            if (open && !this.reportedSubmenus.has('missing')) {
                this.reportedSubmenus.add('missing');
                console.log('[GlobalMenu] GTK submenu has no supported submenu-action attribute');
            }
            return;
        }
        const {group, key, name} = entry;
        if (!group.has_action(key) || !group.get_action_enabled(key)) {
            if (open) console.log('[GlobalMenu] GTK submenu action unavailable');
            return;
        }
        const state = group.get_action_state(key);
        if (state?.get_type_string() !== 'b') {
            if (open) console.log('[GlobalMenu] GTK submenu action has unsupported state type');
            return;
        }
        const wasOpen = this.openActions.has(name);
        if (wasOpen === open && state.get_boolean() === open) return;
        if (open) this.openActions.set(name, entry);
        else this.openActions.delete(name);
        if (wasOpen !== open || state.get_boolean() !== open)
            group.change_action_state(key, GLib.Variant.new_boolean(open));
    }
    async activate(id) {
        const command = this.commands.get(id);
        if (this.closed || !command || global.display.focus_window !== this.window) return;
        const {group, key, target} = command;
        if (!group.has_action(key) || !group.get_action_enabled(key)) return;
        const type = group.get_action_parameter_type(key);
        if (type ? !target || !target.is_of_type(type) : !!target) return;
        group.activate_action(key, target);
    }
    destroy() {
        if (this.closed) return;
        this.closed = true;
        this.callback = null;
        for (const {group, key} of this.openActions.values()) {
            if (group.has_action(key) && group.get_action_state(key)?.get_type_string() === 'b')
                group.change_action_state(key, GLib.Variant.new_boolean(false));
        }
        this.openActions.clear();
        this.submenuActions.clear();
        for (const [object, signal] of this.connections) object.disconnect(signal);
        this.connections = [];
        for (const [model, signal] of this.watched) model.disconnect(signal);
        this.watched.clear();
        this.window = null;
        this.commands.clear();
        this.ids.clear();
        this.groups.clear();
        this.model = null;
    }
}
