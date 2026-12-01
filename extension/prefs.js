// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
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
        const reset = new Adw.ActionRow({title: _('Restore default settings')});
        const button = new Adw.ButtonContent({label: _('Reset'), icon_name: 'edit-undo-symbolic'});
        const resetButton = new Gtk.Button({child: button, valign: Gtk.Align.CENTER});
        resetButton.connect('clicked', () => {
            for (const key of ['show-system', 'show-app', 'show-hud', 'show-menus', 'experimental-atspi']) settings.reset(key);
        });
        reset.add_suffix(resetButton);
        visibility.add(reset);
        appearance.add(visibility);
        window.add(appearance);
        const page = new Adw.PreferencesPage({title: _('Compatibility'), icon_name: 'preferences-system-symbolic'});
        const group = new Adw.PreferencesGroup({title: _('Experimental providers')});
        const row = new Adw.SwitchRow({
            title: _('Accessibility menu discovery'),
            subtitle: _('Reserved for experimental AT-SPI support. Not yet active in the panel.'),
        });
        settings.bind('experimental-atspi', row, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(row);
        page.add(group);
        window.add(page);
    }
}
