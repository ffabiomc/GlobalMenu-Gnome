// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const NAME = 'com.canonical.AppMenu.Registrar';
const PATH = '/com/canonical/AppMenu/Registrar';
const XML = '<node><interface name="' + NAME + '"><method name="RegisterWindow"><arg type="u" direction="in"/><arg type="o" direction="in"/></method><method name="UnregisterWindow"><arg type="u" direction="in"/></method><method name="GetMenuForWindow"><arg type="u" direction="in"/><arg type="s" direction="out"/><arg type="o" direction="out"/></method><method name="GetMenus"><arg type="a(uso)" direction="out"/></method><signal name="WindowRegistered"><arg type="u"/><arg type="s"/><arg type="o"/></signal><signal name="WindowUnregistered"><arg type="u"/></signal></interface></node>';
export class Registrar {
    constructor(changed, failed = null) {
        this.failed = failed;
        this.destroyed = false;
        this.bus = Gio.DBus.session;
        this.entries = new Map();
        this.changed = changed;
        this.active = false;
        this.object = Gio.DBusExportedObject.wrapJSObject(XML, this);
        // Export before announcing the well-known name so early clients can register.
        this.object.export(this.bus, PATH);
        this.exported = true;
        this.owner = Gio.bus_own_name_on_connection(this.bus, NAME, Gio.BusNameOwnerFlags.DO_NOT_QUEUE,
            () => {
                if (this.destroyed) return;
                try {
                    this.active = true;
                    console.log('[GlobalMenu] AppMenu registrar acquired');
                } catch (error) {
                    console.warn('[GlobalMenu] Registrar export failed');
                    this.failed?.();
                    this.destroy();
                }
            }, () => {
                if (this.exported) { this.object.unexport(); this.exported = false; }
                this.active = false;
                this.entries.clear();
                if (!this.destroyed) this.failed?.();
            });
        this.signal = this.bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus',
            'NameOwnerChanged', '/org/freedesktop/DBus', null, Gio.DBusSignalFlags.NONE,
            (_bus, _sender, _path, _iface, _signal, params) => {
                const [name, oldOwner, newOwner] = params.deepUnpack();
                if (!newOwner && name === oldOwner)
                    for (const [id, entry] of this.entries)
                        if (entry.sender === name) this.remove(id);
            });
    }
    RegisterWindowAsync([id, path], invocation) {
        const sender = invocation.get_sender();
        const old = this.entries.get(id);
        if (!this.active || !id || !sender?.startsWith(':') || path === '/' || (old && old.sender !== sender) || (!old && this.entries.size >= 4096)) {
            invocation.return_dbus_error(NAME + '.Rejected', 'Registration rejected');
            return;
        }
        this.entries.set(id, {sender, path});
        invocation.return_value(new GLib.Variant('()', []));
        this.object.emit_signal('WindowRegistered', new GLib.Variant('(uso)', [id, sender, path]));
        this.changed?.();
    }
    UnregisterWindowAsync([id], invocation) {
        if (this.entries.get(id)?.sender === invocation.get_sender()) this.remove(id);
        invocation.return_value(new GLib.Variant('()', []));
    }
    GetMenuForWindow(id) {
        const entry = this.entries.get(id);
        return entry ? [entry.sender, entry.path] : ['', '/'];
    }
    GetMenus() {
        return [...this.entries].map(([id, entry]) => [id, entry.sender, entry.path]);
    }
    remove(id) {
        if (!this.entries.delete(id)) return;
        if (this.active) this.object.emit_signal('WindowUnregistered', new GLib.Variant('(u)', [id]));
        this.changed?.();
    }
    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.changed = null;
        this.failed = null;
        Gio.bus_unown_name(this.owner);
        this.bus.signal_unsubscribe(this.signal);
        if (this.exported) { this.object.unexport(); this.exported = false; }
        this.active = false;
        this.entries.clear();
    }
}
