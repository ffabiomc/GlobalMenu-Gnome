# 0.1.20 — experimental DBusMenu support

Fedora 45 testing of 0.1.19 found that VS Code in XWayland registered a Canonical menu. After installing libdbusmenu and restarting the session, GetLayout returned eight empty top-level branches. AboutToShow(92) returned false, but a subsequent GetLayout returned 28 File menu elements. This establishes lazy loading, not yet successful GUI integration.

Changes: recognize children-display=submenu, request AboutToShow on opening, refresh even when its result is false, normalize variant properties, bound traversal, reuse stable menu actors, and require libdbusmenu in the RPM. Persistent registrar remains experimental and opt-in. Recovery releases it when a focused registered X11 window has failed or unsupported discovery; restart affected applications if native menus do not return.

## Acceptance checklist

- Run validation workflow and confirm all tests pass.
- Publish the experimental RPM for 0.1.20 and install it; log out and back in.
- Enable persistent registrar before launching VS Code. Fully exit existing VS Code processes normally, then run `code --ozone-platform=x11`.
- Verify eight top-level menus, File contents, nested Preferences and Open Recent, disabled Save All, shortcuts, and harmless commands such as New Text File.
- Switch between VS Code windows and LibreOffice documents. Check stale menus, flicker, and focus latency.
- Test disabling persistent mode and restarting VS Code; confirm native menu recovery.
- Confirm Wayland-native applications are not incorrectly associated with X11 registrations.

The dependency is a compatibility precaution: the observed before/after test does not isolate the library from the session restart. No native Wayland Electron support is claimed. Runtime validation and performance improvements remain unverified.
