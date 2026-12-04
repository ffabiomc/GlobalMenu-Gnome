// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {launcherStatus, enableLauncher, restoreLauncher} from './launcherManager.js';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class GlobalMenuPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings('org.gnome.shell.extensions.globalmenu');
        const appearance = new Adw.PreferencesPage({title: _('Appearance'), icon_name: 'preferences-desktop-appearance-symbolic'});
        const visibility = new Adw.PreferencesGroup({title: _('Panel visibility')});
        for (const [key, title] of [
            ['show-system', _('Show distribution logo and system menu')],
            ['show-app', _('Show active application name')],
            ['show-hud', _('Show command search')],
            ['show-menus', _('Show application menus')],
        ]) {
            const toggle = new Adw.SwitchRow({title});
            settings.bind(key, toggle, 'active', Gio.SettingsBindFlags.DEFAULT);
            visibility.add(toggle);
        }
        const shortcut = new Adw.EntryRow({title: _('Command search shortcut'), show_apply_button: true});
        shortcut.set_text(settings.get_strv('hud-shortcut')[0] ?? '');
        shortcut.connect('apply', () => {
            const value = shortcut.get_text().trim();
            const [ok, key, mods] = Gtk.accelerator_parse(value);
            if (!value || (ok && mods && Gtk.accelerator_valid(key, mods))) {
                settings.set_strv('hud-shortcut', value ? [Gtk.accelerator_name(key, mods)] : []);
                shortcut.remove_css_class('error');
            } else shortcut.add_css_class('error');
        });
        visibility.add(shortcut);
        const reset = new Adw.ActionRow({title: _('Restore default settings')});
        const button = new Adw.ButtonContent({label: _('Reset'), icon_name: 'edit-undo-symbolic'});
        const resetButton = new Gtk.Button({child: button, valign: Gtk.Align.CENTER});
        resetButton.connect('clicked', () => {
            for (const key of ['show-system', 'show-app', 'show-hud', 'show-menus', 'experimental-atspi', 'experimental-native-hide', 'experimental-persistent-registrar', 'hud-shortcut']) settings.reset(key);
            shortcut.set_text(settings.get_strv('hud-shortcut')[0] ?? '');
        });
        reset.add_suffix(resetButton);
        visibility.add(reset);
        appearance.add(visibility);
        window.add(appearance);
        const page = new Adw.PreferencesPage({title: _('Compatibility'), icon_name: 'preferences-system-symbolic'});
        const group = new Adw.PreferencesGroup({title: _('Experimental providers')});
        const row = new Adw.SwitchRow({
            title: _('Accessibility menu discovery'),
            subtitle: _('Experimental AT-SPI fallback for applications without native menu providers.'),
        });
        settings.bind('experimental-atspi', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        const nativeHide = new Adw.SwitchRow({
            title: _('Hide native LibreOffice menu (experimental)'),
            subtitle: _('Uses a session-wide menu registrar. Disable if any application loses its menu.'),
        });
        settings.bind('experimental-native-hide', nativeHide, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(nativeHide);
        const persistent = new Adw.SwitchRow({
            title: _('Persistent menu registrar (experimental)'),
            subtitle: _('May hide native menus in other applications. Disable if menus become unavailable. Restart applications after enabling.'),
        });
        settings.bind('experimental-persistent-registrar', persistent, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(persistent);
        page.add(group);
        window.add(page);
        const apps = new Adw.PreferencesPage({title: _('Applications'), icon_name: 'application-x-executable-symbolic'});
        const launchers = new Adw.PreferencesGroup({title: _('XWayland compatibility'), description: _('Optional per-user launcher changes. Save your work and fully restart the application after changing its launcher. You may need to log out and back in.')});
        const vscode = new Adw.ActionRow({title: 'Visual Studio Code'});
        const enable = new Gtk.Button({label: _('Enable XWayland'), valign: Gtk.Align.CENTER});
        const restore = new Gtk.Button({label: _('Restore launcher'), valign: Gtk.Align.CENTER});
        const status = new Adw.ActionRow({title: _('Launcher status')});
        const refresh = () => {
            enable.sensitive = false;
            restore.sensitive = false;
            try {
                const state = launcherStatus();
                enable.sensitive = state === 'available';
                restore.sensitive = state === 'managed';
                vscode.subtitle = ({
                    available: _('Native RPM launcher available'),
                    managed: _('XWayland launcher configured'),
                    custom: _('Existing custom launcher preserved'),
                    missing: _('Supported application not found'),
                })[state];
            } catch (error) {
                vscode.subtitle = _('Cannot inspect launcher');
                status.subtitle = String(error.message ?? error);
            }
        };
        const change = operation => {
            try {
                operation();
                status.subtitle = _('Launcher updated. Restart the application; keep the persistent registrar enabled for global menus.');
            } catch (error) {
                status.subtitle = String(error.message ?? error);
            }
            refresh();
        };
        enable.connect('clicked', () => change(enableLauncher));
        restore.connect('clicked', () => change(restoreLauncher));
        vscode.add_suffix(enable);
        vscode.add_suffix(restore);
        launchers.add(vscode);
        launchers.add(status);
        apps.add(launchers);
        window.add(apps);
        refresh();
    }
}
