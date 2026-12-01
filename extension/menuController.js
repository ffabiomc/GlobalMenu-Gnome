// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import {Hud} from './hud.js';
import {providerOrder} from './profiles.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {DBusMenu} from './dbusMenu.js';
import {GtkMenu} from './gtkMenu.js';
import {AtspiMenu} from './atspiMenu.js';

const unpack = v => v?.deepUnpack ? v.deepUnpack() : v;
const label = p => String(unpack(p.label) ?? '').replace(/__|_/g, s => s === '__' ? '_' : '');
export class MenuController {
    constructor(uuid, settings) {
        this.settings = settings;
        this.uuid = uuid;
        this.buttons = [];
        this.generation = 0;
        this.revision = 0;
        this.hud = new Hud(uuid);
        settings.bind('show-hud', this.hud.button, 'visible', Gio.SettingsBindFlags.GET);
    }
    clear() {
        this.generation++;
        this.hud.setModel(null, () => {});
        this.pending?.cancel();
        this.client?.destroy();
        this.pending = this.client = null;
        this.clearButtons();
    }
    clearButtons() {
        for (const button of this.buttons) button.destroy();
        this.buttons = [];
    }
    async focus(window) {
        this.clear();
        if (!window) return;
        const generation = this.generation;
        this.pending = new Gio.Cancellable();
        try {
            let client = null;
            const pending = this.pending;
            const appId = Shell.WindowTracker.get_default().get_window_app(window)?.get_id();
            for (const provider of providerOrder(appId, this.settings.get_boolean('experimental-atspi'))) {
                if (generation !== this.generation || pending.is_cancelled()) return;
                try {
                    client = provider === 'gtk' ? GtkMenu.forWindow(window) :
                        provider === 'dbusmenu' ? await DBusMenu.forWindow(window, pending) :
                        await AtspiMenu.forWindow(window, pending);
                } catch (_) { /* Try next provider when unavailable. */ }
                if (client) break;
            }
            if (generation !== this.generation) { client?.destroy(); return; }
            if (!client) return;
            this.client = client;
            client.watch(() => this.refresh(generation));
            await this.refresh(generation);
        } catch (_) {
            // Missing registrar or unsupported application: keep window controls.
        }
    }
    async refresh(generation) {
        const client = this.client;
        if (!client || generation !== this.generation) return;
        const revision = ++this.revision;
        try {
            const root = await client.layout();
            if (generation !== this.generation || revision !== this.revision) return;
            this.clearButtons();
            this.hud.setModel(root, id => {
                if (client === this.client && generation === this.generation && revision === this.revision)
                    client.activate(id).catch(() => {});
            });
            let count = 0;
            const budget = {remaining: 500};
            for (const raw of root[2] ?? []) {
                const [id, props, children] = unpack(raw);
                if (unpack(props.visible) === false || !label(props) || !children?.length) continue;
                if (count >= 24) break;
                const button = new PanelMenu.Button(0, label(props), false);
                this.buttons.push(button);
                this.settings.bind('show-menus', button, 'visible', Gio.SettingsBindFlags.GET);
                button.add_style_class_name('globalmenu-panel-button');
                button.add_child(new St.Label({text: label(props), y_align: Clutter.ActorAlign.CENTER, style_class: 'globalmenu-menu-title'}));
                button.reactive = unpack(props.enabled) !== false;
                this.populate(button.menu, children, client, budget, 0, revision);
                Main.panel.addToStatusArea(this.uuid + '-menu-' + count, button, 2 + count, 'left');
                count++;
            }
        } catch (_) {
            if (generation === this.generation && revision === this.revision) {
                this.clearButtons();
                this.hud.setModel(null, () => {});
            }
        }
    }
    populate(menu, children, client, budget, depth, revision) {
        if (depth >= 5) return;
        for (const raw of children) {
            if (--budget.remaining < 0) return;
            const [id, props, nested] = unpack(raw);
            if (unpack(props.visible) === false) continue;
            if (unpack(props.type) === 'separator') {
                menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
                continue;
            }
            const title = label(props);
            if (!title) continue;
            let item;
            if (nested?.length) {
                item = new PopupMenu.PopupSubMenuMenuItem(title);
                this.populate(item.menu, nested, client, budget, depth + 1, revision);
            } else {
                item = new PopupMenu.PopupMenuItem(title);
                const shortcut = unpack(props.shortcut);
                const first = Array.isArray(shortcut) ? unpack(shortcut[0]) : null;
                const accelerator = unpack(props.accel);
                const hint = Array.isArray(first) ? first.map(unpack).join('+') :
                    typeof accelerator === 'string' ? accelerator.replace(/<([^>]+)>/g, '$1+') : '';
                if (hint && hint.length <= 80) {
                    item.label.x_expand = true;
                    item.add_child(new St.Label({text: hint, style_class: 'globalmenu-shortcut', y_align: Clutter.ActorAlign.CENTER}));
                }
                const toggle = unpack(props['toggle-type']);
                if (toggle && unpack(props['toggle-state']) === 1)
                    item.setOrnament(toggle === 'radio' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.CHECK);
                item.connect('activate', () => {
                    if (client === this.client && revision === this.revision) client.activate(id).catch(() => {});
                });
            }
            item.setSensitive(unpack(props.enabled) !== false);
            menu.addMenuItem(item);
        }
    }
    destroy() { this.clear(); this.hud.destroy(); }
}
