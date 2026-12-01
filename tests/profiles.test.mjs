import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source = await readFile(new URL('../extension/profiles.js', import.meta.url), 'utf8');
const {providerOrder} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
test('KDE and LibreOffice prefer DBusMenu', () => {
    for (const id of ['org.kde.dolphin.desktop', 'org.kde.kate.desktop', 'libreoffice-writer.desktop'])
        assert.deepEqual(providerOrder(id), ['dbusmenu', 'gtk']);
});
test('GTK and unknown applications prefer GTK', () => {
    for (const id of ['org.gnome.Nautilus.desktop', 'firefox.desktop', null])
        assert.deepEqual(providerOrder(id), ['gtk', 'dbusmenu']);
});
test('accessibility is strictly opt-in and last', () => {
    assert.deepEqual(providerOrder('org.kde.kate.desktop', true), ['dbusmenu', 'gtk', 'atspi']);
    assert.deepEqual(providerOrder(null, true), ['gtk', 'dbusmenu', 'atspi']);
    assert.ok(!providerOrder(null).includes('atspi'));
});
