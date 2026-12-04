# GlobalMenu-Gnome

Target: Fedora 45, GNOME Shell 51, Wayland (runtime validation pending).

## Milestones
1. Reversible panel and focused-window tracking.
2. Native D-Bus menu adapters with asynchronous calls and cancellation.
3. Optional AT-SPI adapter; no synthetic keyboard input by default.
4. Application profiles, HUD, preferences and translations.
5. Multi-monitor behavior, accessibility, packaging and runtime tests.

Preserve original menus unless an application explicitly supports hiding them. Never invent enabled application commands. No root, SELinux changes, or Wayland security bypass. Restore all actors and disconnect signals on disable.

Acceptance: test enable/disable, focus switching, closing windows, lock/unlock, missing menu providers, and repeated activation on Fedora 45. No compatibility claim before runtime tests.

## Rust / egui / eframe compatibility

- Target PhotoCraft as an initial manual compatibility test, without assuming its application ID or exported interfaces.
- Inspect GTK/DBusMenu and optional AT-SPI exports; custom-rendered egui menus are not automatically native menus.
- Investigate egui AccessKit accessibility support and whether actionable menu semantics are exposed on Linux.
- Document an opt-in native menu export integration for cooperating Rust applications, including dynamic state and focused-window validation.
- Provide explicitly labeled shortcut profiles only for verified commands when native export is unavailable.
- Test Wayland and XWayland separately; switching to XWayland alone does not create an exported menu.
- Preserve original menus unless a cooperating application supports safe hiding. No synthetic or guessed commands, security bypasses, or mandatory external daemon.
- Acceptance: correct active-document targeting, dynamic state where supported, safe fallback, and no regressions to LibreOffice.

Status: planned; no egui provider or PhotoCraft compatibility verified yet.
