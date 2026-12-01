// SPDX-License-Identifier: GPL-3.0-or-later
export function providerOrder(appId, accessibility = false) {
    const id = String(appId ?? '').toLowerCase().replace(/\.desktop$/, '');
    const legacyFirst = /^(org\.kde\.|libreoffice(?:-|$)|org\.libreoffice\.)/.test(id);
    const order = legacyFirst ? ['dbusmenu', 'gtk'] : ['gtk', 'dbusmenu'];
    if (accessibility) order.push('atspi');
    return order;
}
