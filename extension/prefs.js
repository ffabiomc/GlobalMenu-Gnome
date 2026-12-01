// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class GlobalMenuPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings('org.gnome.shell.extensions.globalmenu');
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
