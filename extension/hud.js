// SPDX-License-Identifier: GPL-3.0-or-later
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

const unpack = v => v?.deepUnpack ? v.deepUnpack() : v;
const normalize = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export class Hud {
    constructor(uuid) {
        this.button = new PanelMenu.Button(0, _('Search commands'), false);
        this.button.add_child(new St.Icon({icon_name:'system-search-symbolic', style_class:'system-status-icon'}));
        this.entry = new St.Entry({hint_text:_('Search commands…'), can_focus:true, style_class:'search-entry'});
        const search = new PopupMenu.PopupBaseMenuItem({reactive:false, can_focus:false});
        search.add_child(this.entry);
        this.button.menu.addMenuItem(search);
        this.results = new PopupMenu.PopupMenuSection();
        this.button.menu.addMenuItem(this.results);
        this.commands = [];
        this.entry.clutter_text.connect('text-changed', () => this.render());
        this.button.menu.connect('open-state-changed', (_, open) => {
            if (open) { this.entry.set_text(''); this.entry.grab_key_focus(); this.render(); }
        });
        Main.panel.addToStatusArea(uuid + '-hud', this.button, 0, 'right');
    }
    setModel(root, activate) {
        this.commands = [];
        let budget = 500;
        const visit = (nodes, parents, depth) => {
            if (depth > 6) return;
            for (const raw of nodes ?? []) {
                if (--budget < 0) return;
                const [id, props, children] = unpack(raw);
                if (unpack(props.visible) === false || unpack(props.enabled) === false) continue;
                const label = String(unpack(props.label) ?? '').replace(/__|_/g, s => s === '__' ? '_' : '');
                if (!label || unpack(props.type) === 'separator') continue;
                const path = [...parents, label];
                if (children?.length) visit(children, path, depth + 1);
                else if (!unpack(props.submenu)) this.commands.push({id, path:path.join(' › '), activate});
            }
        };
        visit(root?.[2], [], 0);
        this.render();
    }
    render() {
        this.results.removeAll();
        const words = normalize(this.entry.get_text()).trim().split(/\s+/);
        const matches = this.commands.filter(c => words.every(w => normalize(c.path).includes(w))).slice(0, 15);
        for (const command of matches)
            this.results.addAction(command.path, () => command.activate(command.id));
        if (!matches.length) {
            const item = new PopupMenu.PopupMenuItem(_('No commands available'));
            item.setSensitive(false);
            this.results.addMenuItem(item);
        }
    }
    destroy() { this.commands = []; this.button.destroy(); }
}
