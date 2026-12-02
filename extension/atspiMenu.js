// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {hasState, canActivate} from './atspiPolicy.js';

function call(bus, name, path, iface, method, args, cancel) {
    return new Promise((resolve, reject) => bus.call(name, path, iface, method,
        args, null, Gio.DBusCallFlags.NO_AUTO_START, 1500, cancel, (b, result) => {
            try { resolve(b.call_finish(result).deepUnpack()); }
            catch (e) { reject(e); }
        }));
}
export class AtspiMenu {
    static async forWindow(window, cancel) {
        const pid = window.get_pid();
        if (pid <= 0) return null;
        const [address] = await call(Gio.DBus.session, 'org.a11y.Bus',
            '/org/a11y/bus', 'org.a11y.Bus', 'GetAddress', null, cancel);
        const bus = await new Promise((resolve, reject) =>
            Gio.DBusConnection.new_for_address(address,
                Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT |
                Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION, null, cancel,
                (_, result) => {
                    try { resolve(Gio.DBusConnection.new_for_address_finish(result)); }
                    catch (e) { reject(e); }
                }));
        const client = new AtspiMenu(bus, pid);
        const cancellation = cancel.connect(() => client.cancel.cancel());
        let timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
            timeout = 0;
            client.cancel.cancel();
            return GLib.SOURCE_REMOVE;
        });
        try {
            let pidMatches = 0, activeFrames = 0, titleMatches = 0;
            const candidates = new Map();
            const ownerPids = new Set();
            const ownerNames = new Map();
            let windowName = '?';
            try {
                const [ok, bytes] = GLib.file_get_contents(`/proc/${pid}/comm`);
                if (ok) windowName = new TextDecoder().decode(bytes).trim();
            } catch (_) {}
            const [apps] = await client.query(['org.a11y.atspi.Registry', '/org/a11y/atspi/accessible/root'], 'Accessible', 'GetChildren');
            for (const ref of apps.slice(0, 64)) {
                if (client.cancel.is_cancelled() || cancel.is_cancelled()) break;
                let ownerPid;
                try {
                    [ownerPid] = await call(bus, 'org.freedesktop.DBus', '/org/freedesktop/DBus',
                        'org.freedesktop.DBus', 'GetConnectionUnixProcessID',
                        new GLib.Variant('(s)', [ref[0]]), client.cancel);
                } catch (_) {
                    if (client.cancel.is_cancelled()) break;
                    continue;
                }
                ownerPids.add(ownerPid);
                try {
                    const [ok, bytes] = GLib.file_get_contents(`/proc/${ownerPid}/comm`);
                    if (ok) ownerNames.set(ownerPid, new TextDecoder().decode(bytes).trim());
                } catch (_) { /* process exited or procfs unavailable */ }
                if (ownerPid === pid) {
                    pidMatches++;
                    client.root = ref;
                    const [windows] = await client.query(ref, 'Accessible', 'GetChildren');
                    if (windows.length > 32) { client.destroy(); return null; }
                    const matches = [];
                    for (const child of windows.slice(0, 32)) {
                        if (cancel.is_cancelled() || client.cancel.is_cancelled()) break;
                        if (child[0] !== ref[0]) continue;
                        const [role] = await client.query(child, 'Accessible', 'GetRoleName');
                        if (!['frame', 'dialog', 'window'].includes(role)) continue;
                        const [states] = await client.query(child, 'Accessible', 'GetState');
                        // ATSPI_STATE_ACTIVE = 1.
                        if (!(states[0] & 2)) continue;
                        activeFrames++;
                        const [name] = await call(bus, child[0], child[1],
                            'org.freedesktop.DBus.Properties', 'Get',
                            new GLib.Variant('(ss)', ['org.a11y.atspi.Accessible', 'Name']), client.cancel);
                        const title = name?.deepUnpack ? name.deepUnpack() : name;
                        if (title && title === window.get_title()) { matches.push(child); titleMatches++; }
                    }
                    for (const child of matches)
                        candidates.set(JSON.stringify(child), {root: ref, child});
                }
            }
            if (apps.length <= 64 && candidates.size === 1 && !cancel.is_cancelled() &&
                !client.cancel.is_cancelled() && global.display.focus_window === window) {
                const {root, child} = candidates.values().next().value;
                client.root = root;
                client.window = window;
                client.windowRoot = child;
                return client;
            }
            console.log(`[GlobalMenu] AT-SPI: apps=${apps.length}, windowPid=${pid}:${windowName}, ownerPids=${[...ownerPids].map(p => `${p}:${ownerNames.get(p) ?? '?'}`).join(',')}, pidMatches=${pidMatches}, activeFrames=${activeFrames}, titleMatches=${titleMatches}`);
        } catch (e) { client.destroy(); throw e; }
        finally { if (timeout) GLib.source_remove(timeout); if (cancellation) cancel.disconnect(cancellation); }
        client.destroy();
        return null;
    }
    constructor(bus, pid) {
        this.bus = bus;
        this.pid = pid;
        this.cancel = new Gio.Cancellable();
        this.closed = false;
        this.commands = new Map();
        this.nextId = 0;
    }
    query(ref, iface, method, args = null) {
        return call(this.bus, ref[0], ref[1], 'org.a11y.atspi.' + iface, method, args, this.cancel);
    }
    async discoverBars() {
        // Discovery only: do not expose or invoke accessibility actions until
        // focused-window identity and action semantics are validated.
        if (global.display.focus_window !== this.window) return [];
        const queue = [[this.windowRoot, 0]];
        const bars = [];
        let budget = 48;
        const visited = new Set();
        const roles = new Map();
        while (queue.length && budget-- > 0 && !this.closed) {
            const [ref, depth] = queue.shift();
            if (visited.has(ref[1])) continue;
            visited.add(ref[1]);
            const [role] = await this.query(ref, 'Accessible', 'GetRoleName');
            roles.set(role, (roles.get(role) ?? 0) + 1);
            if (role === 'menu bar') { bars.push(ref); continue; } // ATSPI_ROLE_MENU_BAR
            if (depth >= 5 || !['frame', 'dialog', 'window', 'panel', 'filler', 'tool bar', 'section', 'grouping', 'application', 'document web', 'embedded'].includes(role)) continue;
            const [children] = await this.query(ref, 'Accessible', 'GetChildren');
            for (const child of children.slice(0, 24))
                if (child[0] === this.root[0]) queue.push([child, depth + 1]);
        }
        console.log(`[GlobalMenu] AT-SPI discovery: visited=${visited.size}, roles=${JSON.stringify(Object.fromEntries(roles))}, remaining=${queue.length}`);
        return global.display.focus_window === this.window ? bars : [];
    }
    async layout() {
        // Serialize snapshots so an older request cannot overwrite newer commands.
        const previous = this.layoutQueue ?? Promise.resolve();
        const task = previous.catch(() => {}).then(() => {
            if (this.closed || this.cancel.is_cancelled() ||
                global.display.focus_window !== this.window) return [0, {}, []];
            return this.readLayout();
        });
        this.layoutQueue = task;
        try { return await task; }
        finally { if (this.layoutQueue === task) this.layoutQueue = null; }
    }
    async readLayout() {
        let timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 4000, () => {
            timeout = 0;
            this.cancel.cancel();
            return GLib.SOURCE_REMOVE;
        });
        try {
        const bars = await this.discoverBars();
        console.log(`[GlobalMenu] AT-SPI: menu bars=${bars.length}`);
        let budget = 100;
        const commands = new Map();
        const visited = new Set();
        const deadline = GLib.get_monotonic_time() + 2000000;
        const visit = async (ref, depth) => {
            if (depth > 5 || --budget < 0 || this.closed ||
                global.display.focus_window !== this.window ||
                GLib.get_monotonic_time() > deadline ||
                ref[0] !== this.root[0] || visited.has(ref[1])) return null;
            visited.add(ref[1]);
            const [role] = await this.query(ref, 'Accessible', 'GetRoleName');
            if (role === 'separator') return [++this.nextId, {type: 'separator'}, []];
            if (!['menu', 'menu item', 'check menu item', 'radio menu item'].includes(role)) return null;
            const [name] = await call(this.bus, ref[0], ref[1],
                'org.freedesktop.DBus.Properties', 'Get',
                new GLib.Variant('(ss)', ['org.a11y.atspi.Accessible', 'Name']), this.cancel);
            const [states] = await this.query(ref, 'Accessible', 'GetState');
            const props = {label: String(name?.deepUnpack ? name.deepUnpack() : name), enabled: false};
            if (role === 'check menu item' || role === 'radio menu item') {
                props['toggle-type'] = role === 'radio menu item' ? 'radio' : 'checkmark';
                props['toggle-state'] = hasState(states, 4) ? 1 : 0;
            }
            const children = [];
            const nodeId = ++this.nextId;
            const isBranch = role === 'menu' || hasState(states, 42) || hasState(states, 9);
            if (isBranch) props.enabled = hasState(states, 8);
            else {
                try {
                    const [actions] = await this.query(ref, 'Action', 'GetActions');
                    const index = actions.findIndex(a => canActivate({
                        sameWindow: global.display.focus_window === this.window,
                        sameOwner: ref[0] === this.root[0], role, states, actionName: a[0],
                    }));
                    if (index >= 0) {
                        props.enabled = true;
                        commands.set(nodeId, {ref, index, name: actions[index][0]});
                    }
                } catch (_) { /* unsupported action */ }
            }
            if (isBranch) {
                props.submenu = true;
                const [refs] = await this.query(ref, 'Accessible', 'GetChildren');
                for (const child of refs.slice(0, 32)) {
                    const node = await visit(child, depth + 1);
                    if (node) children.push(node);
                }
            }
            return [nodeId, props, children];
        };
        const children = [];
        for (const bar of bars) {
            const [refs] = await this.query(bar, 'Accessible', 'GetChildren');
            for (const ref of refs.slice(0, 24)) {
                const node = await visit(ref, 0);
                if (node) children.push(node);
            }
        }
        const valid = !this.closed && global.display.focus_window === this.window && !this.cancel.is_cancelled();
        this.commands = valid ? commands : new Map();
        return [0, {}, valid ? children : []];
        } catch (error) {
            this.commands.clear();
            throw error;
        } finally { if (timeout) GLib.source_remove(timeout); }
    }
    watch(callback) {
        // Refresh after validated activation; no global event subscription.
        this.callback = callback;
    }
    async activate(id) {
        const command = this.commands.get(id);
        const focused = () => !this.closed && !this.cancel.is_cancelled() && global.display.focus_window === this.window;
        if (!command || !focused()) return;
        const {ref, index, name} = command;
        const [role] = await this.query(ref, 'Accessible', 'GetRoleName');
        const [states] = await this.query(ref, 'Accessible', 'GetState');
        const [actions] = await this.query(ref, 'Action', 'GetActions');
        if (actions[index]?.[0] !== name || !canActivate({
            sameWindow: focused(), sameOwner: ref[0] === this.root[0],
            role, states, actionName: name,
        })) return;
        // Revalidate ancestry against the originally matched window.
        let current = ref;
        const ancestry = new Set();
        let matched = false;
        for (let depth = 0; depth < 12 && focused(); depth++) {
            if (current[0] !== this.root[0] || ancestry.has(current[1])) return;
            ancestry.add(current[1]);
            if (current[1] === this.windowRoot[1]) { matched = true; break; }
            const [parent] = await call(this.bus, current[0], current[1],
                'org.freedesktop.DBus.Properties', 'Get',
                new GLib.Variant('(ss)', ['org.a11y.atspi.Accessible', 'Parent']), this.cancel);
            current = parent?.deepUnpack ? parent.deepUnpack() : parent;
            if (!current?.[1]) return;
        }
        if (!matched || !focused() || this.commands.get(id) !== command) return;
        const [performed] = await this.query(ref, 'Action', 'DoAction', new GLib.Variant('(i)', [index]));
        if (performed && focused()) this.callback?.();
    }
    destroy() {
        if (this.closed) return;
        this.closed = true;
        this.commands.clear();
        this.callback = null;
        this.cancel.cancel();
        this.bus.close(null, (bus, result) => {
            try { bus.close_finish(result); } catch (_) {}
        });
    }
}
