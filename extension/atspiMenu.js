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
                    return client;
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
        const queue = [[this.root, 0]];
        const bars = [];
        let budget = 48;
        while (queue.length && budget-- > 0 && !this.closed) {
            const [ref, depth] = queue.shift();
            const [role] = await this.query(ref, 'Accessible', 'GetRole');
            if (role === 34) { bars.push(ref); continue; } // ATSPI_ROLE_MENU_BAR
            if (depth >= 3) continue;
            const [children] = await this.query(ref, 'Accessible', 'GetChildren');
            for (const child of children.slice(0, 24))
                if (child[0] === this.root[0]) queue.push([child, depth + 1]);
        }
        return bars;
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
