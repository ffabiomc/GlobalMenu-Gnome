// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import St from 'gi://St';
import Pango from 'gi://Pango';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import Meta from 'gi://Meta';
import {Hud} from './hud.js';
import {providerOrder} from './profiles.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {DBusMenu} from './dbusMenu.js';
import {GtkMenu} from './gtkMenu.js';
import {AtspiMenu} from './atspiMenu.js';
import {ViewCache} from './viewCache.js';

const unpack = v => v?.deepUnpack ? v.deepUnpack() : v;
const label = p => String(unpack(p.label) ?? '').replace(/__|_/g, s => s === '__' ? '_' : '');
const topIdsMatch = (a, b) => {
    const ids = root => JSON.stringify(root?.[2] ?? [], (key, value) =>
        Array.isArray(value) && value.length === 3 && typeof value[0] === 'number' && typeof value[1] === 'object'
            ? [value[1]?.type === 'separator' ? 0 : value[0], {}, value[2]] : value);
    return ids(a) === ids(b);
};
export class MenuController {
    constructor(uuid, settings, appButton) {
        this.appButton = appButton;
        this.settings = settings;
        this.uuid = uuid;
        this.buttons = [];
        this.generation = 0;
        this.revision = 0;
        this.revisionSeq = 0;
        this.viewSeq = 0;
        this.layoutEpoch = 0;
        this.gtkCache = new ViewCache(8, (window, entry) => this.disposeEntry(window, entry));
        this.hud = new Hud(uuid);
        settings.bind('show-hud', this.hud.button, 'visible', Gio.SettingsBindFlags.GET);
    }
    clear(retainGtk = false) {
        this.generation++;
        const view = retainGtk && this.lastCacheable ? {buttons: this.buttons, topSignature: this.topSignature,
            revision: this.revision, epoch: this.layoutEpoch, layout: this.layoutKey()} : null;
        this.diagnostic = {status: 'idle', provider: null, attempts: []};
        this.signature = null;
        this.lastRoot = null;
        this.topSignature = null;
        if (this.refreshSource) { GLib.source_remove(this.refreshSource); this.refreshSource = 0; }
        this.hud.setModel(null, () => {});
        this.pending?.cancel();
        if (retainGtk && this.client instanceof GtkMenu && !this.client.closed && this.client.window && this.lastCacheable) {
            const client = this.client;
            const window = client.window;
            client.suspend();
            const signal = window.connect('unmanaged', () => this.evictGtk(window));
            const keep = view?.buttons.length && view.topSignature;
            if (keep) {
                for (const button of view.buttons) {
                    button.menu.close(false);
                    Gio.Settings.unbind(button, 'visible');
                    button.hide();
                    (button.container ?? button).hide();
                }
                this.buttons = [];
            }
            this.gtkCache.set(window, {client, signal, view: keep ? view : null});

        } else this.client?.destroy();
        if (!retainGtk) this.gtkCache.clear();
        this.lastCacheable = false;
        this.pending = this.client = null;
        this.clearButtons();
    }
    evictGtk(window) {
        this.gtkCache.evict(window);
    }
    disposeEntry(window, entry) {
        try { window.disconnect(entry.signal); } catch (_) {}
        entry.client.destroy();
        this.disposeView(entry.view);
    }
    takeGtk(window) {
        const entry = this.gtkCache.take(window);
        if (!entry) return null;
        try { window.disconnect(entry.signal); } catch (_) {}
        return entry;
    }
    disposeView(view) {
        for (const button of view?.buttons ?? []) button.destroy();
    }
    layoutKey() {
        const left = Main.panel._leftBox;
        const own = new Set([...this.buttons, ...this.gtkCache.values().flatMap(e => e.view?.buttons ?? [])].map(b => b.container ?? b));
        const occupied = (left?.get_children() ?? []).filter(a => a.visible && !own.has(a))
            .map(a => a.get_preferred_width(-1)[1]);
        return JSON.stringify([Main.panel.get_width(), Main.layoutManager.primaryMonitor?.width,
            Main.panel._rightBox?.get_preferred_width(-1)[1], !!this.clockRight,
            this.appButton?.get_preferred_width(-1)[1], occupied,
            St.ThemeContext.get_for_stage(global.stage).scale_factor,
            this.settings.get_boolean('show-menus')]);
    }
    clearButtons() {
        for (const button of this.buttons) button.destroy();
        this.buttons = [];
    }
    async focus(window) {
        const started = GLib.get_monotonic_time();
        this.clear(true);
        if (!window) return;
        const generation = this.generation;
        this.pending = new Gio.Cancellable();
        let client = null;
        let cachedView = null;
        try {
            let initialRoot = null;
            let selectedProvider = null;
            let cacheHit = false;
            const pending = this.pending;
            const appId = Shell.WindowTracker.get_default().get_window_app(window)?.get_id();
            const providers = providerOrder(appId, this.settings.get_boolean('experimental-atspi'));
            this.diagnostic = {status: 'discovering', provider: null, attempts: [], skipped: [], appId: appId ?? 'unknown', clientType: window.get_client_type()};
            console.log(`[GlobalMenu] Discovery: ${appId ?? 'unknown'}; client type=${window.get_client_type()}; providers=${providers.join(',')}`);
            for (const provider of providers) {
                if (generation !== this.generation || pending.is_cancelled()) return;
                // Canonical AppMenu requires a real X11 window ID.
                if (provider === 'dbusmenu' && window.get_client_type() !== Meta.WindowClientType.X11) {
                    if (generation === this.generation && !pending.is_cancelled())
                        this.diagnostic.skipped.push('dbusmenu (X11 only)');
                    continue;
                }
                try {
                    const entry = provider === 'gtk' ? this.takeGtk(window) : null;
                    const cached = entry?.client ?? null;
                    cachedView = entry?.view ?? null;
                    cacheHit = !!cached;
                    client = provider === 'gtk' ? (cached ?? await GtkMenu.forWindow(window, pending, appId)) :
                        provider === 'dbusmenu' ? await DBusMenu.forWindow(window, pending) :
                        await AtspiMenu.forWindow(window, pending);
                    if (generation !== this.generation || pending.is_cancelled()) {
                        client?.destroy();
                        this.disposeView(cachedView);
                        return;
                    }
                    if (client) {
                        // A warm GTK provider already has subscribed menu models.
                        initialRoot = await (cached ? client.layout() : client.initialLayout ? client.initialLayout(pending) : client.layout());
                        if (cached && (!initialRoot?.[2]?.some(item => item[2]?.length) || !client.commands.size)) {
                            this.disposeView(cachedView);
                            cachedView = null;
                            client.destroy();
                            client = await GtkMenu.forWindow(window, pending, appId);
                            cacheHit = false;
                            initialRoot = client ? await client.initialLayout(pending) : null;
                        }
                        if (generation !== this.generation || pending.is_cancelled()) {
                            client?.destroy();
                            this.disposeView(cachedView);
                            return;
                        }
                        if (client && (initialRoot?.[2] ?? []).some(raw => {
                            const [, props, children] = unpack(raw);
                            return unpack(props.visible) !== false && label(props) && (children?.length || (client.lazyMenus && unpack(props.submenu) === true));
                        })) { selectedProvider = provider; break; }
                    }
                } catch (error) { console.log(`[GlobalMenu] Provider failed: ${provider}: ${error.message}`); }
                if (generation === this.generation && !pending.is_cancelled()) this.diagnostic.attempts.push(provider);
                console.log(`[GlobalMenu] Provider ${provider}: no usable menu for ${appId ?? 'unknown'}`);
                client?.destroy();
                this.disposeView(cachedView);
                cachedView = null;
                client = null;
                initialRoot = null;
            }
            if (generation !== this.generation || pending.is_cancelled() || global.display.focus_window !== window) { client?.destroy(); this.disposeView(cachedView); return; }
            if (!client) {
                this.diagnostic.status = 'unsupported';
                console.log('[GlobalMenu] No compatible menu provider');
                return;
            }
            console.log(`[GlobalMenu] Selected provider: ${selectedProvider}`);
            this.client = client;
            this.lastCacheable = selectedProvider === 'gtk' && /libreoffice/i.test(appId ?? '');
            this.diagnostic.provider = selectedProvider;
            this.diagnostic.status = 'selected';
            client.watch(() => this.scheduleRefresh(generation, client.stableIds ? 0 : 100), () => {
                if (generation !== this.generation || client !== this.client) return;
                console.log('[GlobalMenu] Menu exporter disconnected; clearing stale menu');
                this.clear();
                this.onRefreshComplete?.();
                if (global.display.focus_window === window) this.focus(window);
            });
            const viewHit = !!cachedView && cachedView.epoch === this.layoutEpoch && cachedView.layout === this.layoutKey();
            if (viewHit) {
                this.buttons = cachedView.buttons;
                this.topSignature = cachedView.topSignature;
                this.revision = cachedView.revision;
            } else this.disposeView(cachedView);
            cachedView = null;
            const adoptedButtons = viewHit ? this.buttons : null;
            const renderStarted = GLib.get_monotonic_time();
            await this.refresh(generation, initialRoot);
            if (generation === this.generation && this.client === client && this.diagnostic.status === 'selected')
                for (const button of this.buttons) {
                    if (!adoptedButtons?.includes(button)) continue;
                    Gio.Settings.unbind(button, 'visible');
                    (button.container ?? button).show();
                    this.settings.bind('show-menus', button, 'visible', Gio.SettingsBindFlags.GET);
                }
            if (generation === this.generation && this.client === client) {
                const elapsed = Math.round((GLib.get_monotonic_time() - started) / 1000);
                const renderMs = Math.round((GLib.get_monotonic_time() - renderStarted) / 1000);
                console.log(`[GlobalMenu] Focus menu latency: ${elapsed} ms; provider=${selectedProvider}; cache=${cacheHit ? 'hit' : 'miss'}; view=${adoptedButtons && adoptedButtons === this.buttons ? 'hit' : 'miss'}; render=${renderMs} ms`);
            }
        } catch (error) {
            this.disposeView(cachedView);
            if (generation !== this.generation && client !== this.client) client?.destroy();
            if (generation === this.generation) {
                if (this.client === client && client) {
                    this.client = null;
                    this.clearButtons();
                    this.hud.setModel(null);
                    this.lastRoot = null;
                }
                client?.destroy();
                this.diagnostic.status = 'failed';
                this.onRefreshComplete?.();
                console.debug('[GlobalMenu] Menu discovery failed: ' + error.message);
            }
            // Missing registrar or unsupported application: keep window controls.
        }
    }
    invalidateLayout() {
        this.layoutEpoch++;
        for (const entry of this.gtkCache.values()) {
            this.disposeView(entry.view);
            entry.view = null;
        }
        this.signature = null;
        this.topSignature = null;
        if (this.client) this.scheduleRefresh(this.generation, 100);
    }
    scheduleRefresh(generation, delay = 100) {
        if (generation !== this.generation || this.refreshSource || !this.client) return;
        const refresh = () => {
            this.refreshSource = 0;
            this.refresh(generation);
            return GLib.SOURCE_REMOVE;
        };
        this.refreshSource = delay === 0
            ? GLib.idle_add(GLib.PRIORITY_DEFAULT, refresh)
            : GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, refresh);
    }
    async prepareMenu(client, revision, id) {
        if (!client.lazyMenus || client !== this.client || revision !== this.revision || this.rebuildingMenus || this.restoringMenu) return;
        const generation = this.generation;
        try { await client.prepareSubmenu(id); }
        catch (error) { console.log(`[GlobalMenu] AboutToShow failed: ${error.message}`); }
        if (generation === this.generation && client === this.client && revision === this.revision)
            this.scheduleRefresh(generation, 0);
    }
    refreshGtkState(client, revision) {
        if (client.lazyMenus) return;
        if (!client.stableIds || client !== this.client || revision !== this.revision) return;
        if (this.refreshSource) {
            GLib.source_remove(this.refreshSource);
            this.refreshSource = 0;
        }
        this.refresh(this.generation);
    }
    constrainMenu(menu) {
        // Keep GNOME's native submenu scrolling and keyboard navigation.
        menu.actor.add_style_class_name('globalmenu-popup');
        const monitor = Main.layoutManager.primaryMonitor;
        const parent = menu.box.get_parent();
        if (!parent) return;
        const scroll = new St.ScrollView({style_class: 'globalmenu-scroll', overlay_scrollbars: true});
        scroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC);
        if (monitor) scroll.set_style('max-height: ' + Math.max(160, Math.floor(monitor.height * 0.75)) + 'px;');
        parent.remove_child(menu.box);
        scroll.set_child(menu.box);
        parent.add_child(scroll);
        menu.globalScroll = scroll;
    }
    async refresh(generation, initialRoot = null) {
        const client = this.client;
        if (!client || generation !== this.generation) return;
        const request = (this.refreshRequest ?? 0) + 1;
        this.refreshRequest = request;
        const revision = ++this.revisionSeq;
        try {
            const root = initialRoot ?? await client.layout();
            if (generation !== this.generation || client !== this.client || request !== this.refreshRequest) return;
            const signature = JSON.stringify(root[2], (key, value) => Array.isArray(value) && value.length === 3 && typeof value[0] === 'number' && typeof value[1] === 'object' ? [0, value[1], value[2]] : value);
            if (client.stableIds && signature === this.signature && topIdsMatch(root, this.lastRoot)) return;
            this.lastRoot = root;
            const topSignature = JSON.stringify((root[2] ?? []).map(raw => {
                const [id, props, children] = unpack(raw);
                return [id, label(props), unpack(props.visible), unpack(props.enabled), !!children?.length || unpack(props.submenu) === true];
            }));
            if (client.stableIds && this.topSignature === topSignature && this.buttons.length) {
                this.signature = signature;
                this.updateGtkMenus(root, client);
                this.hud.setModel(root, id => {
                    if (client === this.client && generation === this.generation) client.activate(id).catch(() => {});
                });
                return;
            }
            this.topSignature = topSignature;
            this.signature = signature;
            this.revision = revision;
            const viewId = ++this.viewSeq;
            const opened = this.buttons.find(button => button.menu.isOpen);
            const openKey = opened?.globalMenuKey;
            const expanded = new Set();
            const collect = menu => {
                for (const item of menu._getMenuItems()) {
                    if (item.menu?.isOpen && item.globalMenuPath) {
                        expanded.add(item.globalMenuPath);
                        collect(item.menu);
                    }
                }
            };
            if (opened) collect(opened.menu);
            this.rebuildingMenus = true;
            try { this.clearButtons(); } finally { this.rebuildingMenus = false; }
            this.hud.setModel(root, id => {
                if (client === this.client && generation === this.generation && revision === this.revision)
                    client.activate(id).catch(() => {});
            });
            let count = 0;
            let overflow = null;
            const width = Main.layoutManager.primaryMonitor?.width ?? 1024;
            const appWidth = this.appButton?.visible ? this.appButton.get_preferred_width(-1)[1] : 0;
            const rightWidth = Main.panel._rightBox?.get_preferred_width(-1)[1] ?? 0;
            const center = Main.panel._centerBox;
            const centerEmpty = !(center?.get_children() ?? []).some(actor => actor.visible);
            const panelWidth = Main.panel.get_width() || width;
            const leftBox = Main.panel._leftBox;
            const allocated = leftBox?.get_width() ?? 0;
            const ownActors = new Set(this.buttons.map(button => button.container ?? button));
            const occupied = (leftBox?.get_children() ?? []).filter(actor => actor.visible && !ownActors.has(actor))
                .reduce((sum, actor) => sum + actor.get_preferred_width(-1)[1], 0);
            const panelExpanded = this.clockRight && centerEmpty;
            const theoretical = panelExpanded ? panelWidth - rightWidth : width * 0.43;
            const available = Math.max(0, (panelExpanded ? theoretical : Math.min(theoretical, allocated > 1 ? allocated : theoretical)) - Math.max(occupied, appWidth) - 8);
            const overflowProbe = new PanelMenu.Button(0, _('More menus'), false);
            overflowProbe.add_child(new St.Icon({icon_name: 'view-more-symbolic', style_class: 'system-status-icon'}));
            leftBox?.add_child(overflowProbe.container);
            const overflowWidth = Math.ceil(overflowProbe.container.get_preferred_width(-1)[1]);
            overflowProbe.destroy();
            const entries = (root[2] ?? []).map(unpack).filter(([, props, children]) =>
                unpack(props.visible) !== false && label(props) && (children?.length || unpack(props.submenu) === true));
            const measuredWidths = new Map();
            const widths = entries.map(([, props]) => {
                const title = label(props);
                if (measuredWidths.has(title)) return measuredWidths.get(title);
                const probe = new PanelMenu.Button(0, label(props), false);
                const probeLabel = new St.Label({text: label(props), style_class: 'globalmenu-menu-title', y_align: Clutter.ActorAlign.CENTER});
                probe.add_style_class_name('globalmenu-panel-button');
                probeLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
                probe.add_child(probeLabel);
                leftBox?.add_child(probe.container);
                const estimated = Math.ceil(probe.container.get_preferred_width(-1)[1]);
                probe.destroy();
                measuredWidths.set(title, estimated);
                return estimated;
            });
            const limit = 24;
            const allFit = entries.length <= limit && widths.reduce((sum, width) => sum + width, 0) <= available;
            let used = 0;
            const budget = {remaining: 2500};
            for (const [id, props, children] of entries) {
                if (unpack(props.visible) === false || !label(props) || (!children?.length && unpack(props.submenu) !== true)) continue;
                // Once the direct button limit is reached, keep all remaining menus in overflow.
                const estimated = widths[count];
                const reserve = !allFit && count < entries.length - 1 ? overflowWidth : 0;
                if (overflow || count >= limit || used + estimated + reserve > available) {
                    if (!overflow) {
                        overflow = new PanelMenu.Button(0, _('More menus'), false);
                        this.buttons.push(overflow);
                        overflow.globalMenuKey = 'overflow';
                        this.constrainMenu(overflow.menu);
                        overflow.add_child(new St.Icon({icon_name: 'view-more-symbolic', style_class: 'system-status-icon'}));
                        Main.panel.addToStatusArea(`${this.uuid}-v${viewId}-overflow`, overflow, 2 + count, 'left');
                        this.settings.bind('show-menus', overflow, 'visible', Gio.SettingsBindFlags.GET);
                    }
                    const submenu = new PopupMenu.PopupSubMenuMenuItem(label(props));
                    submenu.globalMenuPath = JSON.stringify([label(props)]);
                    submenu.globalId = id;
                    this.populate(submenu.menu, children ?? [], client, budget, 0, revision, [label(props)]);
                    if (!children?.length && client.lazyMenus) {
                        const waiting = new PopupMenu.PopupMenuItem('…');
                        waiting.globalWaiting = true;
                        waiting.setSensitive(false);
                        submenu.menu.addMenuItem(waiting);
                    }
                    submenu.menu.connect('open-state-changed', (_, open) => {
                        if (!this.rebuildingMenus && !this.restoringMenu && client === this.client && revision === this.revision)
                            client.setSubmenuOpen?.(id, open);
                        if (open && !this.rebuildingMenus && !this.restoringMenu) {
                        this.prepareMenu(client, revision, id);
                        this.refreshGtkState(client, revision);
                    }
                    });
                    submenu.setSensitive(unpack(props.enabled) !== false);
                    overflow.menu.addMenuItem(submenu);
                    count++;
                    continue;
                }
                used += estimated;
                const button = new PanelMenu.Button(0, label(props), false);
                this.buttons.push(button);
                button.globalMenuKey = label(props);
                button.globalId = id;
                this.constrainMenu(button.menu);
                this.settings.bind('show-menus', button, 'visible', Gio.SettingsBindFlags.GET);
                button.add_style_class_name('globalmenu-panel-button');
                const titleActor = new St.Label({text: label(props), y_align: Clutter.ActorAlign.CENTER, style_class: 'globalmenu-menu-title'});
                titleActor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
                button.add_child(titleActor);
                button.reactive = unpack(props.enabled) !== false;
                this.populate(button.menu, children ?? [], client, budget, 0, revision, [label(props)]);
                if (!children?.length && client.lazyMenus) {
                    const waiting = new PopupMenu.PopupMenuItem('…');
                    waiting.globalWaiting = true;
                    waiting.setSensitive(false);
                    button.menu.addMenuItem(waiting);
                }
                Main.panel.addToStatusArea(`${this.uuid}-v${viewId}-menu-${count}`, button, 2 + count, 'left');
                button.menu.connect('open-state-changed', (_, open) => {
                    if (this.rebuildingMenus || this.restoringMenu || client !== this.client || revision !== this.revision) return;
                    if (client.stableIds) client.setSubmenuOpen?.(id, open);
                    if (open) {
                        this.prepareMenu(client, revision, id);
                        this.refreshGtkState(client, revision);
                    }
                    else if (client === this.client && this.diagnostic?.provider === 'atspi')
                        this.scheduleRefresh(this.generation, 100);
                });
                button.connect('enter-event', () => {
                    if (button.visible && button.reactive && this.buttons.some(other => other !== button && other.menu.isOpen))
                        button.menu.open();
                    return Clutter.EVENT_PROPAGATE;
                });
                count++;
            }
            const restored = this.buttons.find(button => button.globalMenuKey === openKey && button.visible);
            if (restored) {
                const restore = menu => {
                    for (const item of menu._getMenuItems()) {
                        if (item.menu && expanded.has(item.globalMenuPath)) {
                            item.menu.open();
                            restore(item.menu);
                        }
                    }
                };
                this.restoringMenu = true;
                try {
                    restored.menu.open();
                    restore(restored.menu);
                } finally { this.restoringMenu = false; }
            }
        } catch (error) {
            if (generation === this.generation && request === this.refreshRequest) {
                console.debug('[GlobalMenu] Menu refresh failed: ' + error.message);
                this.signature = null;
                this.topSignature = null;
                this.lastRoot = null;
                if (this.diagnostic) this.diagnostic.status = 'failed';
                this.clearButtons();
                this.hud.setModel(null, () => {});
            }
        } finally {
            if (generation === this.generation && client === this.client && request === this.refreshRequest)
                this.onRefreshComplete?.();
        }
    }
    updateGtkMenus(root, client) {
        const roots = new Map((root[2] ?? []).map(raw => {
            const [id, props, children] = unpack(raw);
            return [id, children ?? []];
        }));
        this.rebuildingMenus = true;
        try {
            for (const button of this.buttons) {
                if (button.globalMenuKey === 'overflow') {
                    for (const item of button.menu._getMenuItems())
                        if (roots.has(item.globalId)) this.reconcileGtk(item.menu, roots.get(item.globalId), client, 0);
                } else if (roots.has(button.globalId)) {
                    this.reconcileGtk(button.menu, roots.get(button.globalId), client, 0);
                }
            }
        } finally { this.rebuildingMenus = false; }
    }
    reconcileGtk(menu, children, client, depth, retried = false) {
        if (depth >= 12) return;
        const desired = children.map(unpack).filter(([, p]) => unpack(p.visible) !== false && (unpack(p.type) === 'separator' || label(p)));
        const existing = menu._getMenuItems();
        if (!desired.length && existing.every(item => item.globalWaiting)) return;
        const same = existing.length === desired.length && desired.every(([id, p, nested], i) => {
            const item = existing[i];
            if (unpack(p.type) === 'separator') return item.globalSeparator;
            return item.globalId === id && item.label?.text === label(p) && !!item.menu === (!!nested?.length || unpack(p.submenu) === true);
        });
        if (!same) {
            if (retried) return;
            const adjustment = menu.globalScroll?.vadjustment;
            const value = adjustment?.value ?? 0;
            // Preserve the unchanged prefix, including any expanded submenu.
            let prefix = 0;
            while (prefix < existing.length && prefix < desired.length) {
                const [id, p, nested] = desired[prefix];
                const item = existing[prefix];
                const matches = unpack(p.type) === 'separator' ? item.globalSeparator :
                    item.globalId === id && item.label?.text === label(p) &&
                    !!item.menu === (!!nested?.length || unpack(p.submenu) === true);
                if (!matches) break;
                prefix++;
            }
            for (let i = existing.length - 1; i >= prefix; i--) existing[i].destroy();
            this.populate(menu, desired.slice(prefix), client, {remaining: 2500}, depth, this.revision);
            if (!desired.length) {
                const waiting = new PopupMenu.PopupMenuItem('…');
                waiting.globalWaiting = true;
                waiting.setSensitive(false);
                menu.addMenuItem(waiting);
            }
            if (adjustment) adjustment.value = Math.min(value, Math.max(0, adjustment.upper - adjustment.page_size));
            // Update retained items as well, without recreating their actors.
            this.reconcileGtk(menu, children, client, depth, true);
            return;
        }
        desired.forEach(([id, p, nested], i) => {
            const item = existing[i];
            if (item.globalSeparator) return;
            const enabled = unpack(p.enabled) !== false;
            if (item.globalEnabled !== enabled) { item.setSensitive(enabled); item.globalEnabled = enabled; }
            if (item.menu) {
                if (nested?.length) this.reconcileGtk(item.menu, nested, client, depth + 1);
                else if (item.menu._getMenuItems().some(child => !child.globalWaiting)) {
                    item.menu.removeAll();
                    const waiting = new PopupMenu.PopupMenuItem('…');
                    waiting.globalWaiting = true;
                    waiting.setSensitive(false);
                    item.menu.addMenuItem(waiting);
                }
            } else {
                const toggle = unpack(p['toggle-type']);
                const ornament = toggle && unpack(p['toggle-state']) === 1 ?
                    (toggle === 'radio' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.CHECK) : PopupMenu.Ornament.NONE;
                if (item.globalOrnament !== ornament) {
                    item.setOrnament(ornament);
                    item.globalOrnament = ornament;
                }
            }
        });
    }
    populate(menu, children, client, budget, depth, revision, path = []) {
        if (depth >= 12) return;
        for (const raw of children) {
            if (--budget.remaining < 0) return;
            const [id, props, nested] = unpack(raw);
            if (unpack(props.visible) === false) continue;
            if (unpack(props.type) === 'separator') {
                const separator = new PopupMenu.PopupSeparatorMenuItem();
                separator.globalSeparator = true;
                menu.addMenuItem(separator);
                continue;
            }
            const title = label(props);
            if (!title) continue;
            let item;
            if (nested?.length || unpack(props.submenu) === true) {
                item = new PopupMenu.PopupSubMenuMenuItem(title);
                item.globalMenuPath = JSON.stringify([...path, title]);
                this.populate(item.menu, nested ?? [], client, budget, depth + 1, revision, [...path, title]);
                item.menu.connect('open-state-changed', (_, open) => {
                    if (!this.rebuildingMenus && !this.restoringMenu && client === this.client && revision === this.revision)
                        client.setSubmenuOpen?.(id, open);
                    if (open && !this.rebuildingMenus && !this.restoringMenu) {
                        this.prepareMenu(client, revision, id);
                        this.refreshGtkState(client, revision);
                    }
                });
                if (!nested?.length) {
                    const waiting = new PopupMenu.PopupMenuItem('…');
                    waiting.globalWaiting = true;
                    waiting.setSensitive(false);
                    item.menu.addMenuItem(waiting);
                    item.menu.connect('open-state-changed', (_, open) => {
                        if (open && !this.restoringMenu && client === this.client && item.menu._getMenuItems().every(child => child.globalWaiting)) this.scheduleRefresh(this.generation);
                    });
                }
            } else {
                item = new PopupMenu.PopupMenuItem(title);
                const shortcut = unpack(props.shortcut);
                const first = Array.isArray(shortcut) ? unpack(shortcut[0]) : null;
                const accelerator = unpack(props.accel);
                const hint = Array.isArray(first) ? first.map(unpack).join('+').replace(/\bControl\+/g, 'Ctrl+') :
                    typeof accelerator === 'string' ? accelerator.replace(/<([^>]+)>/g, '$1+').replace(/\bPrimary\+/gi, 'Ctrl+') : '';
                if (hint && hint.length <= 80) {
                    item.label.x_expand = true;
                    item.add_child(new St.Label({text: hint, style_class: 'globalmenu-shortcut', y_align: Clutter.ActorAlign.CENTER}));
                }
                const toggle = unpack(props['toggle-type']);
                item.globalOrnament = toggle && unpack(props['toggle-state']) === 1 ?
                    (toggle === 'radio' ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.CHECK) : PopupMenu.Ornament.NONE;
                item.setOrnament(item.globalOrnament);
                item.connect('activate', () => {
                    if (client === this.client && revision === this.revision) client.activate(id).catch(() => {});
                });
            }
            item.globalId = id;
            item.globalEnabled = unpack(props.enabled) !== false;
            item.setSensitive(item.globalEnabled);
            menu.addMenuItem(item);
        }
    }
    destroy() { this.clear(); this.hud.destroy(); }
}
