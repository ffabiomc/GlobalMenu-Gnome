// SPDX-License-Identifier: GPL-3.0-or-later
export function providerOrder(appId, accessibility = false) {
    const id = String(appId ?? '').toLowerCase().replace(/\.desktop$/, '');
    const legacyFirst = /^(org\.kde\.|libreoffice(?:-|$)|org\.libreoffice\.)/.test(id);
    // LibreOffice exports GTK menus directly, including on Wayland.
    const libreOffice = /^(libreoffice(?:-|$)|org\.libreoffice\.)/.test(id);
    const electron = /^(code(?:-insiders|-oss)?|codium|com\.visualstudio\.code(?:-insiders)?|com\.microsoft\.vscode|com\.vscodium\.codium)$/.test(id);
    const order = (legacyFirst && !libreOffice) || electron ? ['dbusmenu', 'gtk'] : ['gtk', 'dbusmenu'];
    if (accessibility) order.push('atspi');
    return order;
}
