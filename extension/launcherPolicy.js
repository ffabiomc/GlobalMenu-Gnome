// SPDX-License-Identifier: GPL-3.0-or-later
// Only transform the known native RPM executable, never arbitrary commands.
export function configureVSCodeLauncher(source) {
    let section = '';
    let main = false;
    const lines = source.split(/\r?\n/);
    const result = [];
    for (const line of lines) {
        if (/^\[.*\]$/.test(line)) {
            section = line;
            result.push(line);
            if (section === '[Desktop Entry]') {
                result.push('DBusActivatable=false');
            }
            continue;
        }
        if (section === '[Desktop Entry]' && /^DBusActivatable=/.test(line))
            continue;
        if ((section === '[Desktop Entry]' || section.startsWith('[Desktop Action ')) && line.startsWith('Exec=')) {
            const match = /^Exec=(\/usr\/share\/code\/code)(?=\s|$)(.*)$/.exec(line);
            if (!match)
                throw new Error('Unsupported VS Code launcher command');
            const args = match[2];
            if (/--ozone-platform(?:=|\s)/.test(args))
                throw new Error('Existing graphics override; manual review required');
            result.push('Exec=' + match[1] + ' --ozone-platform=x11' + args);
            if (section === '[Desktop Entry]') main = true;
        } else {
            result.push(line);
        }
    }
    if (!main) throw new Error('Missing VS Code launcher');
    return result.join('\n');
}
