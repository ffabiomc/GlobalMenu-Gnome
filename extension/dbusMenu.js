// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import GLib from 'gi://GLib';

function call(bus, name, path, iface, method, params, cancellable) {
    return new Promise((resolve, reject) => {
        bus.call(name, path, iface, method, params, null,
            Gio.DBusCallFlags.NO_AUTO_START, 3000, cancellable,
            (connection, result) => {
                try { resolve(connection.call_finish(result).deepUnpack()); }
                catch (error) { reject(error); }
            });
    });
}

export class DBusMenu {
    constructor(name, path, window) {
        this.window = window;
        this.closed = false;
        this.stableIds = true;
        this.lazyMenus = true;
        this.openRequests = new Map();
        this.name = name;
        this.path = path;
        this.bus = Gio.DBus.session;
        this.cancel = new Gio.Cancellable();
        this.signals = [];
    }
    static async forWindow(window, cancellable) {
        // Canonical registrar uses X11 window IDs, not Mutter internal IDs.
        if (window.get_client_type() !== Meta.WindowClientType.X11) return null;
        const match = /^0x([0-9a-f]+)(?:\s|$)/i.exec(window.get_description());
        if (!match) return null;
        const xid = Number.parseInt(match[1], 16);
        if (!Number.isInteger(xid) || xid <= 0 || xid > 0xffffffff) return null;
        const [name, path] = await call(Gio.DBus.session,
            'com.canonical.AppMenu.Registrar', '/com/canonical/AppMenu/Registrar',
            'com.canonical.AppMenu.Registrar', 'GetMenuForWindow',
            new GLib.Variant('(u)', [xid]), cancellable);
        if (!name || !path || path === '/' || cancellable.is_cancelled() ||
            global.display.focus_window !== window) return null;
        // A registrar entry alone does not establish ownership of the window.
        const [uniqueOwner] = await call(Gio.DBus.session,
            'org.freedesktop.DBus', '/org/freedesktop/DBus',
            'org.freedesktop.DBus', 'GetNameOwner',
            new GLib.Variant('(s)', [name]), cancellable);
        if (!uniqueOwner?.startsWith(':')) return null;
        const [ownerPid] = await call(Gio.DBus.session,
            'org.freedesktop.DBus', '/org/freedesktop/DBus',
            'org.freedesktop.DBus', 'GetConnectionUnixProcessID',
            new GLib.Variant('(s)', [uniqueOwner]), cancellable);
        if (window.get_pid() <= 0 || ownerPid !== window.get_pid() ||
            cancellable.is_cancelled() || global.display.focus_window !== window) return null;
        return new DBusMenu(uniqueOwner, path, window);
    }
    async layout() {
        const [, root] = await call(this.bus, this.name, this.path,
            'com.canonical.dbusmenu', 'GetLayout',
            new GLib.Variant('(iias)', [0, 5, []]), this.cancel);
        return this.normalize(root);
    }
    normalize(raw) {
        const [id, props, children] = raw?.deepUnpack ? raw.deepUnpack() : raw;
        const display = props['children-display'];
        return [id, {...props, submenu: (display?.deepUnpack ? display.deepUnpack() : display) === 'submenu'}, children.map(child => this.normalize(child))];
    }
    async prepareSubmenu(id) {
        if (this.closed || global.display.focus_window !== this.window || !Number.isInteger(id)) return;
        if (this.openRequests.has(id)) return this.openRequests.get(id);
        const task = call(this.bus, this.name, this.path, 'com.canonical.dbusmenu',
            'AboutToShow', new GLib.Variant('(i)', [id]), this.cancel);
        this.openRequests.set(id, task);
        try { await task; } finally { this.openRequests.delete(id); }
    }
    async activate(id) {
        if (this.closed || global.display.focus_window !== this.window || !Number.isInteger(id)) return;
        await call(this.bus, this.name, this.path, 'com.canonical.dbusmenu',
            'Event', new GLib.Variant('(isvu)', [id, 'clicked',
                new GLib.Variant('i', 0), 0]), this.cancel);
    }
    watch(callback, disconnected = null) {
        const lost = () => {
            if (this.closed) return;
            this.destroy();
            disconnected?.();
        };
        this.signals.push(this.bus.signal_subscribe('org.freedesktop.DBus',
            'org.freedesktop.DBus', 'NameOwnerChanged', '/org/freedesktop/DBus',
            this.name, Gio.DBusSignalFlags.NONE, (_bus, _sender, _path, _iface, _signal, params) => {
                const [name, oldOwner, newOwner] = params.deepUnpack();
                if (!this.closed && name === this.name && oldOwner === this.name && !newOwner) {
                    lost();
                }
            }));
        for (const signal of ['LayoutUpdated', 'ItemsPropertiesUpdated'])
            this.signals.push(this.bus.signal_subscribe(this.name,
                'com.canonical.dbusmenu', signal, this.path, null,
                Gio.DBusSignalFlags.NONE, callback));
        // Cover the race between initial layout retrieval and signal subscription.
        call(this.bus, 'org.freedesktop.DBus', '/org/freedesktop/DBus',
            'org.freedesktop.DBus', 'NameHasOwner',
            new GLib.Variant('(s)', [this.name]), this.cancel)
            .then(([owned]) => { if (!owned) lost(); })
            .catch(() => { if (!this.closed) lost(); });
    }
    destroy() {
        if (this.closed) return;
        this.closed = true;
        this.window = null;
        this.cancel.cancel();
        for (const id of this.signals) this.bus.signal_unsubscribe(id);
        this.signals = [];
    }
}
