import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnosticHint} from '../extension/diagnosticPolicy.js';
test('do not suggest workarounds for working or discovering menus', () => {
    for (const status of ['selected', 'discovering', 'idle'])
        assert.equal(diagnosticHint('com.microsoft.VSCode.desktop', 'wayland', status), null);
});
test('Electron and Chromium native Wayland hints', () => {
    for (const id of ['com.microsoft.VSCode.desktop', 'com.google.Chrome', 'org.chromium.Chromium', 'VSCodium'])
        assert.equal(diagnosticHint(id, 'wayland', 'unsupported'), 'electron-xwayland');
});
test('Qt and KDE hints', () => {
    assert.equal(diagnosticHint('org.kde.kate', 'wayland', 'unsupported'), 'qt-xwayland');
});
test('PhotoCraft custom menu hint', () => {
    assert.equal(diagnosticHint('PhotoCraft', 'wayland', 'unsupported'), 'custom-menu');
});
test('X11 does not recommend switching to X11 again', () => {
    assert.equal(diagnosticHint('com.microsoft.VSCode.desktop', 'x11', 'failed'), 'check-registrar');
});
test('unknown applications use conservative fallback', () => {
    assert.equal(diagnosticHint(null, 'unknown', 'unsupported'), 'no-export');
});
