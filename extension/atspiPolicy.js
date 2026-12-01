// SPDX-License-Identifier: GPL-3.0-or-later
// AT-SPI state indices from AtspiStateType.
export function hasState(words, index) {
    return !!((words[index >>> 5] ?? 0) & (1 << (index & 31)));
}
export function canActivate({sameWindow, sameOwner, role, states, actionName}) {
    return sameWindow === true && sameOwner === true &&
        ['menu item', 'check menu item', 'radio menu item'].includes(role) &&
        hasState(states, 8) && hasState(states, 24) &&
        !hasState(states, 6) && !hasState(states, 27) && !hasState(states, 3) && !hasState(states, 9) && !hasState(states, 42) &&
        ['click', 'activate'].includes(actionName);
}
