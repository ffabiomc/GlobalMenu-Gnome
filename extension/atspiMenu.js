// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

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
        try {
            const [apps] = await client.query(['org.a11y.atspi.Registry', '/org/a11y/atspi/accessible/root'], 'Accessible', 'GetChildren');
            for (const ref of apps.slice(0, 64)) {
                const [ownerPid] = await call(bus, 'org.freedesktop.DBus', '/org/freedesktop/DBus',
                    'org.freedesktop.DBus', 'GetConnectionUnixProcessID',
                    new GLib.Variant('(s)', [ref[0]]), cancel);
                if (ownerPid === pid) {
                    client.root = ref;
                    const [windows] = await client.query(ref, 'Accessible', 'GetChildren');
                    const matches = [];
                    for (const child of windows.slice(0, 32)) {
                        if (cancel.is_cancelled()) break;
                        if (child[0] !== ref[0]) continue;
                        const [role] = await client.query(child, 'Accessible', 'GetRoleName');
                        if (!['frame', 'dialog', 'window'].includes(role)) continue;
                        const [states] = await client.query(child, 'Accessible', 'GetState');
                        // ATSPI_STATE_ACTIVE = 1.
                        if (!(states[0] & 2)) continue;
                        const [name] = await call(bus, child[0], child[1],
                            'org.freedesktop.DBus.Properties', 'Get',
                            new GLib.Variant('(ss)', ['org.a11y.atspi.Accessible', 'Name']), cancel);
                        const title = name?.deepUnpack ? name.deepUnpack() : name;
                        if (title && title === window.get_title()) matches.push(child);
                    }
                    if (matches.length === 1 && !cancel.is_cancelled() &&
                        global.display.focus_window === window) {
                        client.window = window;
                        client.windowRoot = matches[0];
                        return client;
                    }
                    break;
                }
            }
        } catch (e) { client.destroy(); throw e; }
        client.destroy();
        return null;
    }
    constructor(bus, pid) {
        this.bus = bus;
        this.pid = pid;
        this.cancel = new Gio.Cancellable();
        this.closed = false;
    }
    query(ref, iface, method, args = null) {
        return call(this.bus, ref[0], ref[1], 'org.a11y.atspi.' + iface, method, args, this.cancel);
    }
    async layout() {
        // Discovery only: do not expose or invoke accessibility actions until
        // focused-window identity and action semantics are validated.
        if (global.display.focus_window !== this.window) return [];
        const queue = [[this.windowRoot, 0]];
        const bars = [];
        let budget = 48;
        while (queue.length && budget-- > 0 && !this.closed) {
            const [ref, depth] = queue.shift();
            const [role] = await this.query(ref, 'Accessible', 'GetRoleName');
            if (role === 'menu bar') { bars.push(ref); continue; } // ATSPI_ROLE_MENU_BAR
            if (depth >= 3 || !['frame', 'dialog', 'window', 'panel', 'filler', 'tool bar'].includes(role)) continue;
            const [children] = await this.query(ref, 'Accessible', 'GetChildren');
            for (const child of children.slice(0, 24))
                if (child[0] === this.root[0]) queue.push([child, depth + 1]);
        }
        return global.display.focus_window === this.window ? bars : [];
    }
    destroy() {
        if (this.closed) return;
        this.closed = true;
        this.cancel.cancel();
        this.bus.close(null, (bus, result) => {
            try { bus.close_finish(result); } catch (_) {}
        });
    }
}
