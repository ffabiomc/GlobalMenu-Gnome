# GlobalMenu GNOME

A macOS-inspired global application menu for GNOME Shell, with Linux distribution branding.

**Status: experimental development.** Target: GNOME Shell 51 on Fedora/Wayland. Runtime compatibility is not yet verified.

## Features

- Distribution logo and system actions.
- Active application name and basic window controls.
- Native GTK and DBusMenu providers, with optional experimental AT-SPI fallback.
- Searchable command HUD (Super+Shift+Space by default).
- Overflow menus, pointer navigation and appearance preferences.
- English plus 13 gettext translation catalogs.

## Installation

Download a successful ZIP build from [Actions](https://github.com/ffabiomc/GlobalMenu-Gnome/actions) or a published package from [Releases](https://github.com/ffabiomc/GlobalMenu-Gnome/releases), when available.

Check your GNOME version first:

```sh
gnome-shell --version
gnome-extensions install --force globalmenu-gnome.zip
```

Log out and back in, then:

```sh
gnome-extensions enable globalmenu@ffabiomc.github.io
gnome-extensions prefs globalmenu@ffabiomc.github.io
```

For a published RPM, use `sudo dnf install ./PACKAGE.rpm` with the actual downloaded filename. Do not install both formats simultaneously.

## Compatibility and safety

Applications must export compatible menus or expose supported accessibility menu roles. Universal compatibility is not promised. Native application menus are not forcibly hidden. AT-SPI is disabled by default. The extension itself requires no root privileges.

Disable the extension if problems occur:

```sh
gnome-extensions disable globalmenu@ffabiomc.github.io
```

## Development

Run `node --test tests/*.test.mjs` and `glib-compile-schemas --strict extension/schemas`. CI also checks JavaScript syntax and compiles translations. Static checks do not certify GNOME runtime compatibility.

See [roadmap](docs/ROADMAP.md), [testing guide](docs/TESTING.md), [distribution branding](docs/DISTRIBUTION-BRANDING.md) and [accessibility design](docs/ATSPI.md).

## License

GPL-3.0-or-later. See the [GNU GPL version 3](https://www.gnu.org/licenses/gpl-3.0.html). The complete license text must accompany distributed packages.
