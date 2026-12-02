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

## KDE Wayland protocol verification (2026-12-02)

- The [upstream MIT-licensed protocol XML](https://github.com/KDE/plasma-wayland-protocols/blob/master/src/protocols/appmenu.xml) associates a client-owned wl_surface with a D-Bus service and object path using org_kde_kwin_appmenu_manager.create and org_kde_kwin_appmenu.set_address.
- The [Wayland Explorer compatibility table](https://wayland.app/protocols/kde-appmenu) lists KWin 6.7 supporting version 2 and Mutter 51 without support. Confirm on the target machine with `wayland-info | grep -F org_kde_kwin_appmenu_manager` (requires wayland-info).
- [Electron issue 34335](https://github.com/electron/electron/issues/34335) includes a June 2026 report of Electron 42.1.0 exporting DBusMenu but registering it via the X11 path, not associating it with a Wayland surface. This report is not a test of the user's VS Code build.

Decision: do not implement a speculative KDE provider or require patched Mutter. Preserve GTK and opt-in AT-SPI; investigate XWayland as an optional compatibility path only, with explicit consent before changing application launch settings. Do not hide native menus without a validated replacement. Native Wayland Electron support remains unresolved.

## XWayland compatibility investigation

Electron documents `--ozone-platform=x11` as a per-process XWayland selection. Its [X11 menu implementation](https://github.com/electron/electron/blob/main/shell/browser/ui/views/global_menu_bar_x11.cc) exports canonical DBusMenu using an X11 window identifier. This is a candidate compatibility path, not a verified VS Code fix.

Safety blocker: [Electron #56066](https://github.com/electron/electron/issues/56066) reports a native menu remaining hidden after registrar removal in Electron 45.5.0 on Wayland. Do not enable a session-wide experimental registrar for Electron by default. [VS Code #334058](https://github.com/microsoft/vscode/issues/334058) also documents a version-specific crash involving appmenu-gtk-module; do not inject that module or alter GTK configuration automatically.

Test plan: save work, exit VS Code completely, launch `code --ozone-platform=x11`, verify window protocol in GlobalMenu diagnostics, and check for a real canonical export. Do not start an additional registrar on a production desktop merely to force export. Return to normal launch by exiting and reopening without the flag. Full registrar experiments require a disposable session and explicit opt-in. Native Wayland support and Chrome integration remain unverified.
