// SPDX-License-Identifier: GPL-3.0-or-later
import St from 'gi://St';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import Meta from 'gi://Meta';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import {Extension, InjectionManager, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';

import {MenuController} from './menuController.js';
import {Registrar} from './registrar.js';
import {diagnosticHint} from './diagnosticPolicy.js';

export default class GlobalMenu extends Extension {
    enable() {
        try {
            this._system = new PanelMenu.Button(0.0, _('System menu'), false);
            const id = GLib.get_os_info('ID') || '';
            const logo = GLib.get_os_info('LOGO');
            const names = [logo, id && 'distributor-logo-' + id, 'distributor-logo', 'computer-symbolic'].filter(Boolean);
            this._system.add_child(new St.Icon({gicon: Gio.ThemedIcon.new_from_names(names), style_class: 'system-status-icon', icon_size: 22}));
            Main.panel.addToStatusArea(this.uuid + '-system', this._system, 0, 'left');
            this._system.menu.addAction(_('About this computer'), () => this._launch('gnome-control-center.desktop', ['info-overview']));
            this._system.menu.addAction(_('Settings'), () => this._launch('gnome-control-center.desktop'));
            this._system.menu.addAction(_('Software'), () => this._launch('org.gnome.Software.desktop'));
            this._system.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            const actions = SystemActions.getDefault();
            for (const [label, method, capability] of [
                [_('Lock screen'), 'activateLockScreen', 'can-lock-screen'],
                [_('Suspend'), 'activateSuspend', 'can-suspend'],
                [_('Restart…'), 'activateRestart', 'can-restart'],
                [_('Power off…'), 'activatePowerOff', 'can-power-off'],
                [_('Log out…'), 'activateLogout', 'can-logout'],
            ]) {
                if (typeof actions[method] !== 'function') continue;
                const item = this._system.menu.addAction(label, () => actions[method]());
                actions.bind_property(capability, item, 'sensitive', 2);
            }
            this._button = new PanelMenu.Button(0.0, _('Application menu'), false);
            this._label = new St.Label({text: _('Desktop'), y_align: Clutter.ActorAlign.CENTER, style_class: 'globalmenu-label'});
            this._label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._button.add_child(this._label);
            Main.panel.addToStatusArea(this.uuid, this._button, 1, 'left');
            this._settings = this.getSettings('org.gnome.shell.extensions.globalmenu');
            this._menus = new MenuController(this.uuid, this._settings, this._button);
            this._menus.onRefreshComplete = () => {
                if (this._registrar) this._syncRegistrar();
            };
            const clock = Main.panel.statusArea.dateMenu?.container;
            const center = Main.panel._centerBox;
            const right = Main.panel._rightBox;
            if (clock && center && right && clock.get_parent() === center) {
                this._clock = {actor: clock, parent: center, index: center.get_children().indexOf(clock)};
                center.remove_child(clock);
                right.insert_child_at_index(clock, 0);
                this._menus.clockRight = true;
            }
            if (this._menus.clockRight) {
                const activities = Main.panel.statusArea.activities?.container;
                const left = Main.panel._leftBox;
                if (activities && activities.get_parent() === left) {
                    this._activities = {actor: activities, parent: left, index: left.get_children().indexOf(activities)};
                    left.remove_child(activities);
                    right.insert_child_at_index(activities, 0);
                }
                this._expandPanel();
            }
            // Do not advertise a registrar until native menu preservation is validated.
            this._registrar = null;
            this._registrarSignal = this._settings.connect('changed::experimental-native-hide', () => this._syncRegistrar());
            this._persistentSignal = this._settings.connect('changed::experimental-persistent-registrar', () => {
                this._syncRegistrar();
                this._lastFocusedWindow = null;
                this._refresh();
            });
            this._hideMenusSignal = this._settings.connect('changed::show-menus', () => this._syncRegistrar());
            this._settings.bind('show-system', this._system, 'visible', Gio.SettingsBindFlags.GET);
            this._settings.bind('show-app', this._button, 'visible', Gio.SettingsBindFlags.GET);
            Main.wm.addKeybinding('hud-shortcut', this._settings, Meta.KeyBindingFlags.NONE,
                Shell.ActionMode.NORMAL, () => {
                    if (this._settings.get_boolean('show-hud'))
                        this._menus.hud.button.menu.toggle();
                });
            this._shortcutRegistered = true;
            this._providerSignal = this._settings.connect('changed::experimental-atspi', () => {
                this._lastFocusedWindow = null;
                this._refresh();
            });
            this._focusSignal = global.display.connect('notify::focus-window', () => this._refresh());
            this._monitorSignal = Main.layoutManager.connect('monitors-changed', () => {
                if (this._monitorRefresh) GLib.source_remove(this._monitorRefresh);
                this._monitorRefresh = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
                    this._monitorRefresh = 0;
                    Main.panel.queue_relayout();
                    this._menus?.invalidateLayout();
                    return GLib.SOURCE_REMOVE;
                });
            });
            this._syncRegistrar();
            this._refresh();
        } catch (error) {
            this.disable();
            throw error;
        }
    }
    _stopRegistrar() {
        const registrar = this._registrar;
        this._registrar = null;
        registrar?.destroy();
    }
    _persistentRegistrarEnabled() {
        return this._settings?.get_boolean('show-menus') &&
            this._settings.get_boolean('experimental-persistent-registrar');
    }
    _syncRegistrar() {
        if (this._registrarRecovery) return;
        if (this._persistentRegistrarEnabled()) {
            const window = global.display.focus_window;
            const diagnostic = this._menus?.diagnostic;
            const match = window?.get_client_type() === Meta.WindowClientType.X11 && /^0x([0-9a-f]+)(?:\s|$)/i.exec(window.get_description());
            const xid = match ? Number.parseInt(match[1], 16) : 0;
            if (xid && this._registrar?.entries.has(xid) && ['failed', 'unsupported'].includes(diagnostic?.status)) {
                this._recoverRegistrar();
                return;
            }
            if (!this._registrar) {
                try {
                    this._registrar = new Registrar(() => this._queueRegistrarRefresh(), () => this._recoverRegistrar());
                } catch (error) {
                    console.warn('[GlobalMenu] Registrar initialization failed: ' + error.message);
                    this._recoverRegistrar();
                }
            }
            return;
        }
        const window = global.display.focus_window;
        const appId = window && Shell.WindowTracker.get_default().get_window_app(window)?.get_id();
        const client = this._menus?.client;
        if (!this._settings?.get_boolean('experimental-native-hide') ||
            !this._settings.get_boolean('show-menus') ||
            !/libreoffice/i.test(appId ?? '') ||
            !client?.stableIds || client.window !== window ||
            !this._menus.lastRoot?.[2]?.some(item => item[2]?.length) ||
            !client.commands?.size || !this._menus.buttons.length) {
            this._stopRegistrar();
            return;
        }
        if (!this._registrar) {
            try { this._registrar = new Registrar(() => this._queueRegistrarRefresh(), () => this._persistentRegistrarEnabled() ? this._recoverRegistrar() : this._stopRegistrar()); }
            catch (error) { console.warn('[GlobalMenu] Conditional registrar unavailable: ' + error.message); }
        }
    }
    _recoverRegistrar() {
        this._stopRegistrar();
        if (this._registrarRecovery) return;
        this._registrarRecovery = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._registrarRecovery = 0;
            if (this._settings?.get_boolean('experimental-persistent-registrar')) {
                this._settings.set_boolean('experimental-persistent-registrar', false);
                Main.notify(_('Menu registrar unavailable'), _('Persistent mode disabled. Restart affected applications if native menus do not return.'));
            }
            return GLib.SOURCE_REMOVE;
        });
    }
    _queueRegistrarRefresh() {
        if (this._registrarRefresh || !this._persistentRegistrarEnabled()) return;
        this._registrarRefresh = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this._registrarRefresh = 0;
            const window = global.display.focus_window;
            if (this._persistentRegistrarEnabled() && window?.get_client_type() === Meta.WindowClientType.X11 &&
                this._menus?.diagnostic.status === 'unsupported') {
                this._lastFocusedWindow = null;
                this._refresh();
            }
            return GLib.SOURCE_REMOVE;
        });
    }
    _expandPanel() {
        const panel = Main.panel;
        const prototype = Object.getPrototypeOf(panel);
        if (typeof prototype.vfunc_allocate !== 'function') return;
        this._panelInjection = new InjectionManager();
        this._panelInjection.overrideMethod(prototype, 'vfunc_allocate', original => function (box) {
            const center = this._centerBox;
            const left = this._leftBox;
            const right = this._rightBox;
            if (this !== panel || !center || !left || !right ||
                center.get_children().some(actor => actor.visible) ||
                this.get_text_direction() === Clutter.TextDirection.RTL)
                return original.call(this, box);
            this.set_allocation(box);
            const width = Math.max(0, box.x2 - box.x1);
            const height = Math.max(0, box.y2 - box.y1);
            const rightWidth = Math.min(width, Math.ceil(right.get_preferred_width(-1)[1]));
            const boundary = width - rightWidth;
            const allocate = (actor, x1, x2) => {
                const childBox = new Clutter.ActorBox();
                childBox.x1 = x1; childBox.x2 = x2;
                childBox.y1 = 0; childBox.y2 = height;
                actor.allocate(childBox);
            };
            allocate(left, 0, boundary);
            allocate(center, boundary, boundary);
            allocate(right, boundary, width);
        });
        panel.queue_relayout();
    }
    _launch(id, args = []) {
        try {
            if (args.length) {
                Gio.Subprocess.new(['gnome-control-center', ...args], Gio.SubprocessFlags.NONE);
            } else {
                const app = Gio.DesktopAppInfo.new(id);
                if (!app) throw new Error(_('Application unavailable'));
                app.launch([], global.create_app_launch_context(0, -1));
            }
        } catch (error) {
            Main.notifyError(_('Unable to open application'), error.message);
        }
    }
    _refresh() {
        const window = global.display.focus_window;
        const app = window ? Shell.WindowTracker.get_default().get_window_app(window) : null;
        this._label.text = app?.get_name() ?? _('Desktop');
        if (this._lastFocusedWindow === window && this._menus?.client && !this._menus.client.closed) {
            this._syncRegistrar();
            return;
        }
        const previous = this._lastFocusedWindow;
        const sameLibreOfficeProcess = previous && window && previous.get_pid() > 0 &&
            previous.get_pid() === window.get_pid() &&
            /libreoffice/i.test(app?.get_id() ?? '') &&
            /libreoffice/i.test(Shell.WindowTracker.get_default().get_window_app(previous)?.get_id() ?? '') &&
            this._registrar?.active;
        this._lastFocusedWindow = window;
        // Avoid toggling the session registrar between documents of the same process.
        // Discovery completion still releases it if the new menu is unusable.
        if (!sameLibreOfficeProcess && !this._persistentRegistrarEnabled()) this._stopRegistrar();
        const controller = this._menus;
        controller?.focus(window).then(() => {
            if (this._menus === controller && global.display.focus_window === window)
                this._syncRegistrar();
        });
        this._button.menu.removeAll();
        this._button.menu.addAction(_('Activities'), () => Main.overview.toggle());
        if (this._persistentRegistrarEnabled())
            this._button.menu.addAction(_('Disable persistent registrar'), () => {
                this._stopRegistrar();
                this._settings.set_boolean('experimental-persistent-registrar', false);
            });
        this._button.menu.addAction(_('Menu diagnostics'), () => {
            const d = this._menus?.diagnostic;
            const status = {idle: _('Idle'), discovering: _('Discovering menus'),
                unsupported: _('No compatible menu'), selected: _('Provider selected'), failed: _('Menu refresh failed')};
            const protocol = d?.clientType === Meta.WindowClientType.WAYLAND ? 'wayland' :
                d?.clientType === Meta.WindowClientType.X11 ? 'x11' : 'unknown';
            const hints = {
                'electron-xwayland': _('Try restarting the application with --ozone-platform=x11 after enabling the experimental persistent registrar. Export is not guaranteed.'),
                'qt-xwayland': _('For testing, try QT_QPA_PLATFORM=xcb with the experimental persistent registrar. Export is not guaranteed.'),
                'custom-menu': _('Custom-rendered menus require an export interface or actionable accessibility support.'),
                'check-registrar': _('Check whether the registrar was active before the application started.'),
                'no-export': _('No compatible menu export was detected. Keep the native menu.'),
            };
            const hint = hints[diagnosticHint(d?.appId, protocol, d?.status)];
            const report = [
                _('Application') + ': ' + (d?.appId ?? '—'),
                _('Window protocol') + ': ' + (d?.clientType === Meta.WindowClientType.WAYLAND ? 'Wayland' :
                    d?.clientType === Meta.WindowClientType.X11 ? 'X11 / XWayland' : '—'),
                _('Status') + ': ' + (status[d?.status] ?? '—'),
                _('Provider') + ': ' + (d?.provider ?? '—'),
                _('Unsuccessful providers') + ': ' + (d?.attempts?.join(', ') || '—'),
                _('Skipped providers') + ': ' + (d?.skipped?.join(', ') || '—'),
                _('Registrar active') + ': ' + (this._registrar?.active ? _('Yes') : _('No')),
                _('Persistent menu registrar (experimental)') + ': ' + (this._persistentRegistrarEnabled() ? _('Yes') : _('No')),
                _('Registered windows') + ': ' + (this._registrar?.entries.size ?? 0),
                ...(hint ? [hint] : []),
            ].join('\n');
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, report);
            Main.notify(_('Menu diagnostics copied'), report);
        });
        if (!window) return;
        const live = () => global.get_window_actors().some(actor => actor.meta_window === window);
        if (app?.can_open_new_window())
            this._button.menu.addAction(_('New window'), () => app.open_new_window(-1));
        if (window.can_minimize())
            this._button.menu.addAction(_('Minimize window'), () => { if (live()) window.minimize(); });
        this._button.menu.addAction(_('Close window'), () => { if (live()) window.delete(global.get_current_time()); });
    }
    disable() {
        if (this._monitorSignal) Main.layoutManager.disconnect(this._monitorSignal);
        this._monitorSignal = 0;
        if (this._monitorRefresh) GLib.source_remove(this._monitorRefresh);
        this._monitorRefresh = 0;
        this._panelInjection?.clear();
        this._panelInjection = null;
        Main.panel.queue_relayout();
        if (this._activities) {
            const {actor, parent, index} = this._activities;
            if (actor.get_parent() === Main.panel._rightBox) {
                Main.panel._rightBox.remove_child(actor);
                parent.insert_child_at_index(actor, Math.min(index, parent.get_n_children()));
            }
            this._activities = null;
        }
        if (this._clock) {
            const {actor, parent, index} = this._clock;
            if (actor.get_parent() === Main.panel._rightBox) {
                Main.panel._rightBox.remove_child(actor);
                parent.insert_child_at_index(actor, Math.min(index, parent.get_n_children()));
            }
            this._clock = null;
        }
        if (this._focusSignal) global.display.disconnect(this._focusSignal);
        this._focusSignal = 0;
        this._lastFocusedWindow = null;
        if (this._shortcutRegistered) Main.wm.removeKeybinding('hud-shortcut');
        this._shortcutRegistered = false;
        if (this._providerSignal) this._settings.disconnect(this._providerSignal);
        this._providerSignal = 0;
        if (this._registrarRecovery) GLib.source_remove(this._registrarRecovery);
        this._registrarRecovery = 0;
        if (this._registrarRefresh) GLib.source_remove(this._registrarRefresh);
        this._registrarRefresh = 0;
        if (this._persistentSignal) this._settings.disconnect(this._persistentSignal);
        this._persistentSignal = 0;
        if (this._registrarSignal) this._settings.disconnect(this._registrarSignal);
        if (this._hideMenusSignal) this._settings.disconnect(this._hideMenusSignal);
        this._registrarSignal = this._hideMenusSignal = 0;
        this._stopRegistrar();
        this._menus?.destroy();
        this._menus = null;
        this._settings = null;
        this._button?.destroy();
        this._system?.destroy();
        this._button = this._system = this._label = null;
    }
}
