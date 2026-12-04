// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {configureVSCodeLauncher} from './launcherPolicy.js';

const name = 'com.microsoft.VSCode.desktop';
const original = '/usr/share/applications/' + name;
const directory = GLib.build_filenamev([GLib.get_user_data_dir(), 'applications']);
const target = Gio.File.new_for_path(GLib.build_filenamev([directory, name]));
const marker = '# Managed by GlobalMenu-Gnome\n';

function read(file) {
    const [, bytes] = file.load_contents(null);
    return new TextDecoder().decode(bytes);
}

export function launcherStatus() {
    if (target.query_exists(null))
        return read(target).startsWith(marker) ? 'managed' : 'custom';
    return Gio.File.new_for_path(original).query_exists(null) ? 'available' : 'missing';
}

export function enableLauncher() {
    if (launcherStatus() !== 'available')
        throw new Error('Existing launcher or missing application');
    GLib.mkdir_with_parents(directory, 0o700);
    const content = marker + configureVSCodeLauncher(read(Gio.File.new_for_path(original)));
    // Exclusive creation: never overwrite a user launcher.
    // Write a private temporary file, then move without OVERWRITE.
    // A concurrent custom launcher must never be replaced.
    const temporary = Gio.File.new_for_path(GLib.build_filenamev([directory, '.globalmenu-' + GLib.uuid_string_random()]));
    try {
        const stream = temporary.create(Gio.FileCreateFlags.PRIVATE, null);
        try {
            stream.write_all(new TextEncoder().encode(content), null);
        } finally {
            stream.close(null);
        }
        temporary.move(target, Gio.FileCopyFlags.NONE, null, null);
    } finally {
        if (temporary.query_exists(null))
            temporary.delete(null);
    }
}

export function restoreLauncher() {
    if (launcherStatus() !== 'managed')
        throw new Error('Launcher is not managed by GlobalMenu');
    // Refuse to remove a managed launcher that has since been edited.
    const expected = marker + configureVSCodeLauncher(read(Gio.File.new_for_path(original)));
    if (read(target) !== expected)
        throw new Error('Launcher changed; manual review required');
    target.delete(null);
}
