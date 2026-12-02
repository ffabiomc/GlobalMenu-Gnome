# XWayland compatibility test

Use a disposable desktop session if testing any additional registrar. Do not change persistent application settings or disable sandboxing.

## Baseline
- Record GNOME Shell version and GlobalMenu version.
- Open LibreOffice, verify global menus and native menu restoration when disabling the extension.
- Close LibreOffice before testing VS Code to avoid its experimental registrar affecting results.

## VS Code
Save work and exit all VS Code windows. Launch `code --ozone-platform=x11`. Focus its window and copy GlobalMenu diagnostics. Record whether the protocol is X11, which providers were attempted, and whether the original menu remains usable.

Run read-only checks:

```sh
busctl --user list | grep -Ei 'code|appmenu|electron'
busctl --user --timeout=5s call com.canonical.AppMenu.Registrar /com/canonical/AppMenu/Registrar com.canonical.AppMenu.Registrar GetMenus
```

An absent registrar is an expected possible result, not proof that Electron cannot export menus. Do not start a registrar on the normal desktop solely for this test. If a menu is exported, verify window association and harmless commands before testing any native menu hiding.

## Rollback
Exit VS Code completely and reopen normally without the flag. Verify native menus remain usable. Repeat the LibreOffice baseline.

## Acceptance
Record actual results separately for native Wayland and XWayland. No compatibility claim until a real menu is displayed and commands are verified. Chrome requires separate testing; VS Code results do not establish Chromium compatibility.
