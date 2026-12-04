// SPDX-License-Identifier: GPL-3.0-or-later
export function diagnosticHint(appId, protocol, status) {
    if (status !== 'unsupported' && status !== 'failed') return null;
    const id = String(appId ?? '').toLowerCase();
    if (protocol === 'wayland' && /vscode|visualstudio|vscodium|chromium|chrome|electron|discord|obsidian/.test(id))
        return 'electron-xwayland';
    if (protocol === 'wayland' && /org\.kde\.|qtcreator/.test(id))
        return 'qt-xwayland';
    if (/photocraft/.test(id)) return 'custom-menu';
    if (protocol === 'x11') return 'check-registrar';
    return 'no-export';
}
