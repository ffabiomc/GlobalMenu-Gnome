// SPDX-License-Identifier: GPL-3.0-or-later
import St from 'gi://St';
import Shell from 'gi://Shell';
import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

export default class GlobalMenu extends Extension {
    enable() {
        this._button = new PanelMenu.Button(0.0, 'GlobalMenu', false);
        this._label = new St.Label({text: _('Desktop'), y_align: 2});
        this._button.add_child(this._label);
        Main.panel.addToStatusArea(this.uuid, this._button, 1, 'left');
        this._focusSignal = global.display.connect('notify::focus-window', () => this._refresh());
        this._refresh();
    }
    _refresh() {
        const window = global.display.focus_window;
        const app = window ? Shell.WindowTracker.get_default().get_window_app(window) : null;
        this._label.text = app?.get_name() ?? _('Desktop');
        this._button.menu.removeAll();
        this._button.menu.addAction(_('Activities'), () => Main.overview.toggle());
        if (window) {
            this._button.menu.addAction(_('Minimize window'), () => {
                if (global.get_window_actors().some(actor => actor.meta_window === window))
                    window.minimize();
            });
            this._button.menu.addAction(_('Close window'), () => {
                if (global.get_window_actors().some(actor => actor.meta_window === window))
                    window.delete(global.get_current_time());
            });
        }
    }
    disable() {
        if (this._focusSignal)
            global.display.disconnect(this._focusSignal);
        this._focusSignal = 0;
        this._button?.destroy();
        this._button = null;
        this._label = null;
    }
}
