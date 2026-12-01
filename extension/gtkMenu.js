// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
const unpack = v => v?.deepUnpack ? v.deepUnpack() : v;

export class GtkMenu {
    static forWindow(window) {
        const name = window.get_gtk_unique_bus_name?.();
        const path = window.get_gtk_menubar_object_path?.();
        if (!name || !path) return null;
        return new GtkMenu(name, path, window);
    }
    constructor(name, path, window) {
        this.window = window;
        this.nextId = 1;
        this.model = Gio.DBusMenuModel.get(Gio.DBus.session, name, path);
        this.groups = new Map();
        for (const [prefix, path] of [
            ['app', window.get_gtk_application_object_path?.()],
            ['win', window.get_gtk_window_object_path?.()],
        ]) {
            if (path) this.groups.set(prefix, Gio.DBusActionGroup.get(Gio.DBus.session, name, path));
        }
        this.connections = [];
        this.commands = new Map();
        this.callback = null;
        this.closed = false;
        this.watched = new Map();
    }
    watch(callback) {
        this.callback = callback;
        for (const group of this.groups.values())
            for (const signal of ['action-added', 'action-removed', 'action-enabled-changed', 'action-state-changed'])
                this.connections.push([group, group.connect(signal, () => this.callback?.())]);
    }
    async layout() {
        if (this.closed) return [0, {}, []];
        this.commands.clear();
        const visited = new Set();
        let remaining = 500;
        const visit = (model, depth) => {
            if (depth > 5) return [];
            visited.add(model);
            if (!this.watched.has(model))
                this.watched.set(model, model.connect('items-changed', () => this.callback?.()));
            const result = [];
            for (let i = 0; i < model.get_n_items() && remaining-- > 0; i++) {
                const attr = key => model.get_item_attribute_value(i, key, null);
                const section = model.get_item_link(i, 'section');
                if (section) {
                    const children = visit(section, depth + 1);
                    if (children.length && result.length) result.push([this.nextId++, {type: 'separator'}, []]);
                    result.push(...children);
                    continue;
                }
                const id = this.nextId++;
                const props = {label: unpack(attr('label')) ?? ''};
                const submenu = model.get_item_link(i, 'submenu');
                const action = unpack(attr('action'));
                const target = attr('target');
                if (action) {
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
                result.push([id, props, submenu ? visit(submenu, depth + 1) : []]);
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
        return [0, {}, children];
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
        for (const [object, signal] of this.connections) object.disconnect(signal);
        this.connections = [];
        for (const [model, signal] of this.watched) model.disconnect(signal);
        this.watched.clear();
        this.window = null;
        this.commands.clear();
        this.groups.clear();
        this.model = null;
    }
}
