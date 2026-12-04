// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {configureVSCodeLauncher} from '../extension/launcherPolicy.js';

const original = '[Desktop Entry]\nName=Visual Studio Code\nExec=/usr/share/code/code %F\nDBusActivatable=true\n[Desktop Action new-window]\nExec=/usr/share/code/code --new-window %F\n';

test('preserves arguments and configures desktop actions', () => {
    const output = configureVSCodeLauncher(original);
    assert.ok(output.includes('Exec=/usr/share/code/code --ozone-platform=x11 %F'));
    assert.ok(output.includes('Exec=/usr/share/code/code --ozone-platform=x11 --new-window %F'));
    assert.ok(output.includes('Name=Visual Studio Code'));
    assert.equal(output.match(/DBusActivatable=/g).length, 1);
    assert.ok(output.includes('DBusActivatable=false'));
});
test('rejects unknown executables', () => {
    assert.throws(() => configureVSCodeLauncher(original.replace('/usr/share/code/code', '/bin/sh')));
});
test('rejects existing graphics overrides', () => {
    assert.throws(() => configureVSCodeLauncher(original.replace('%F', '--ozone-platform=wayland %F')));
});
test('rejects missing main launcher', () => {
    assert.throws(() => configureVSCodeLauncher('[Desktop Entry]\nName=Code\n'));
});
