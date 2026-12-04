// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const bus = Gio.DBus.session;
function call(name, path, iface, method, args, cancel) {
    return new Promise((resolve, reject) => {
        bus.call(name, path, iface, method, args, null, Gio.DBusCallFlags.NO_AUTO_START, 700, cancel,
            (source, result) => {
                try { resolve(source.call_finish(result).deepUnpack()); }
                catch (error) { reject(error); }
            });
    });
}
const daemon = (method, args, cancel) => call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', method, args, cancel);
async function inspect(name, path, cancel) {
    const [xml] = await call(name, path, 'org.freedesktop.DBus.Introspectable', 'Introspect', null, cancel);
    return Gio.DBusNodeInfo.new_for_xml(xml);
}
export async function discoverLibreOffice(window, cancel) {
    const pid = window.get_pid();
    if (!Number.isInteger(pid) || pid <= 0 || cancel.is_cancelled()) return null;
    // Prefer authoritative window metadata over a session-wide scan.
    const directName = window.get_gtk_unique_bus_name?.();
    const directPath = window.get_gtk_menubar_object_path?.();
    if (directName?.startsWith(':') && /^\/org\/libreoffice\/window\/\d+\/menus\/menubar$/.test(directPath ?? '')) {
        const base = directPath.slice(0, -'/menus/menubar'.length);
        try {
            const [ownerPid] = await daemon('GetConnectionUnixProcessID', new GLib.Variant('(s)', [directName]), cancel);
            if (ownerPid === pid) {
                const [actions, menus] = await Promise.all([inspect(directName, base, cancel), inspect(directName, directPath, cancel)]);
                if (!cancel.is_cancelled() && global.display.focus_window === window &&
                    actions.lookup_interface('org.gtk.Actions') && menus.lookup_interface('org.gtk.Menus'))
                    return {name: directName, path: directPath, base};
            }
        } catch (_) {}
    }
    if (cancel.is_cancelled() || global.display.focus_window !== window) return null;
    const [names] = await daemon('ListNames', null, cancel);
    const unique = names.filter(n => n.startsWith(':'));
    if (unique.length > 256) return null;
    const owners = (await Promise.all(unique.map(async name => {
        try {
            const [ownerPid] = await daemon('GetConnectionUnixProcessID', new GLib.Variant('(s)', [name]), cancel);
            return ownerPid === pid ? name : null;
        } catch (_) { return null; }
    }))).filter(Boolean);
    if (cancel.is_cancelled() || owners.length > 8) return null;
    const candidates = [];
    let incomplete = false;
    await Promise.all(owners.map(async name => {
        try {
            const root = await inspect(name, '/org/libreoffice/window', cancel);
            if ((root.nodes ?? []).length > 32) { incomplete = true; return; }
            await Promise.all((root.nodes ?? []).map(async node => {
                const id = node.path;
                if (!/^\d+$/.test(id)) return;
                const base = '/org/libreoffice/window/' + id;
                const path = base + '/menus/menubar';
                try {
                    const [actions, menus] = await Promise.all([inspect(name, base, cancel), inspect(name, path, cancel)]);
                    if (actions.lookup_interface('org.gtk.Actions') && menus.lookup_interface('org.gtk.Menus'))
                        candidates.push({name, path, base});
                } catch (_) {}
            }));
        } catch (_) {}
    }));
    if (cancel.is_cancelled() || global.display.focus_window !== window) return null;
    const exact = candidates.filter(c => c.path === window.get_gtk_menubar_object_path?.() &&
        c.name === window.get_gtk_unique_bus_name?.());
    if (exact.length === 1) return exact[0];
    // Never guess between documents. A unique export is only usable with one window.
    const windows = global.get_window_actors().map(a => a.meta_window).filter(w => w?.get_pid() === pid);
    if (!incomplete && candidates.length === 1 && windows.length === 1 && windows[0] === window) return candidates[0];
    console.log('[GlobalMenu] LibreOffice GTK exports ambiguous or absent: ' + candidates.length);
    return null;
}
