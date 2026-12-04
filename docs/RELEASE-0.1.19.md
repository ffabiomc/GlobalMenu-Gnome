# 0.1.19 — Experimental persistent registrar

The persistent registrar is opt-in and disabled by default. The existing conditional LibreOffice mode remains the default. No application is automatically switched to X11.

## Test procedure
1. Verify the default LibreOffice behavior and compare focus latency with 0.1.18.
2. Enable Persistent menu registrar in Compatibility preferences.
3. Verify ownership with busctl --user status com.canonical.AppMenu.Registrar.
4. Fully exit VS Code, then start code --ozone-platform=x11 with native title bar and classic menu settings.
5. Inspect the application menu diagnostics and busctl --user call com.canonical.AppMenu.Registrar /com/canonical/AppMenu/Registrar com.canonical.AppMenu.Registrar GetMenus.
6. Test Chrome and Qt separately, using their supported XWayland launch options. Do not assume export succeeds.
7. Disable persistent mode from the application menu or preferences. Restart affected applications if native menus do not return.
8. Test competing registrar ownership, extension disable/re-enable, rapid focus changes, and menu visibility changes.
9. Test PhotoCraft separately; custom egui menus are not guaranteed to export.

## Recovery
If the UI is unavailable, disable the extension with:
    gnome-extensions disable globalmenu@ffabiomc.github.io

Restart affected applications if necessary. Persistent mode can also be reset using the extension's preferences. A registrar release cannot guarantee that every application restores its own menu immediately.

## Performance
Focus menu latency logs now include provider cache, visual cache and rendering time. These measurements exclude native-menu hiding and application startup time.

## Limitations
Native Wayland export for Electron/Chromium/Qt is not established. No shortcut fallback or egui-specific provider is included. New strings are translated into Brazilian Portuguese; other locales may fall back to English. Runtime acceptance and CI results remain unverified at documentation time.
