# Global menu interoperability research

## Scope
GNOME Shell 51, Fedora, native Wayland and XWayland. Prefer real application menus; do not require compositor patches, sandbox weakening or keyboard simulation.

## Evidence and limitations
- [Orbit extension review](https://extensions.gnome.org/review/77688): describes D-Bus, curated shortcuts and generic fallback, with an optional external daemon. Full daemon implementation and license audit remain outstanding.
- [Fildem README](https://github.com/gonzaarcr/Fildem/blob/master/README.md): external program and GNOME extension; recommends appmenu-gtk-module configuration. Historical compatibility is not evidence of current native Wayland support.
- [Debian appmenu-registrar](https://packages.debian.org/unstable/x11/appmenu-registrar): Unity-compatible standalone registrar; GTK module menu hiding depends on registrar presence. Session-wide ownership is not a per-window hide guarantee.
- [Noctalia DBusMenu architecture](https://github.com/yolo-labz/noctalia-appmenu/blob/main/docs/architecture/dbusmenu.md): historical D-Bus pipeline; project reports moving to AT-SPI after Qt6 Wayland registration limitations. This is not proof of VS Code compatibility.
- [Electron Wayland issue](https://github.com/electron/electron/issues/34335) and [Firefox issue](https://bugzilla.mozilla.org/show_bug.cgi?id=1956707): upstream leads requiring further source verification.

## Project policy
1. Preserve the working LibreOffice GTK provider and never use Mutter internal IDs as XIDs.
2. Canonical registrar discovery is X11/XWayland only. Validate exporter identity and focused window; test strict PID checks against legitimate helper processes.
3. Do not acquire the session-wide registrar speculatively on native Wayland. A real surface-to-menu association is required.
4. Investigate KDE X11 properties and compositor-side Wayland support separately. No mandatory Mutter replacement.
5. Prioritize diagnostics, bounded discovery, cancellation, connection recovery and test coverage in 0.1.16.
6. AT-SPI remains opt-in; do not execute ambiguous accessibility actions. A VS Code companion extension is optional research, not a full menu importer.
7. No third-party code is incorporated by this report. Verify individual source file licensing before reuse.

## Outstanding verification
Full Orbit, Unity and AppMenu source audits; upstream protocol implementations and license review; runtime regression tests on Fedora; Electron native Wayland menu association. No new compatibility claims are made.
