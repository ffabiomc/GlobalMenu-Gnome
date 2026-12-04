// SPDX-License-Identifier: GPL-3.0-or-later
const unpack = v => v?.deepUnpack ? v.deepUnpack() : v;
export function normalizeMenu(raw, depth = 0, budget = {remaining: 2500}) {
    if (--budget.remaining < 0 || depth > 12) throw new Error('DBusMenu layout limit exceeded');
    const [id, properties, children] = unpack(raw);
    if (!Number.isInteger(id) || !properties || !Array.isArray(children))
        throw new Error('Invalid DBusMenu node');
    const props = Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, unpack(value)]));
    props.submenu = props['children-display'] === 'submenu';
    return [id, props, children.map(child => normalizeMenu(child, depth + 1, budget))];
}
