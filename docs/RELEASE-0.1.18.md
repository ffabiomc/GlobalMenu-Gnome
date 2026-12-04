# 0.1.18 — Experimental LibreOffice performance update

## Changes
- Retain the registrar when switching documents in the same LibreOffice process.
- Bound GTK provider and panel view caching to eight windows.
- Reuse a panel view only after the associated provider and focused window are validated.
- Rediscover incomplete cached menus; discard associated obsolete views.
- Invalidate cached views when layout changes.
- Log focus menu latency and provider cache hits/misses.

## Runtime acceptance (not yet verified)
On Fedora 45 / GNOME Shell 51:
1. Open two Writer documents and alternate focus repeatedly.
2. Switch between Writer and another application, then return.
3. Verify actions affect only the focused document.
4. Verify nested menus, ruler toggles, shortcuts and overflow.
5. Close cached documents; repeat with more than eight windows.
6. Toggle menu visibility, change display scale, disable and re-enable the extension.
7. Verify native menus remain available if discovery fails.
8. Inspect journalctl --user -b for GlobalMenu errors and Focus menu latency.
9. Compare cold and warm focus timings; native menu hiding time is not included in this metric.

## Next milestone
An opt-in session-wide Canonical AppMenu registrar, independent of focus, with conflict detection and recovery. It may cause applications to hide their native menus; do not enable by default until validated. Test XWayland applications started after registrar acquisition. Native Wayland compatibility is not implied. Shortcut fallback profiles are a separate future feature.
