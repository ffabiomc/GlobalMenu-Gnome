// SPDX-License-Identifier: GPL-3.0-or-later
// AT-SPI state indices from AtspiStateType.
export function hasState(words, index) {
    if (!Array.isArray(words) || !Number.isInteger(index) || index < 0 || index >= 64) return false;
    const word = words[index >>> 5];
    return Number.isInteger(word) && word >= 0 && word <= 0xffffffff && !!(word & (1 << (index & 31)));
}
export function canActivate({sameWindow, sameOwner, role, states, actionName}) {
    return Array.isArray(states) && states.length === 2 &&
        states.every(word => Number.isInteger(word) && word >= 0 && word <= 0xffffffff) &&
        sameWindow === true && sameOwner === true &&
        ['menu item', 'check menu item', 'radio menu item'].includes(role) &&
        hasState(states, 8) && hasState(states, 24) &&
        !hasState(states, 6) && !hasState(states, 27) && !hasState(states, 3) && !hasState(states, 9) && !hasState(states, 42) &&
        ['click', 'activate'].includes(actionName);
}
