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
