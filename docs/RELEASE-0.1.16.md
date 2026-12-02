# 0.1.16 — experimental release candidate

Changes: strict X11 exporter identity checks, registrar validation, exporter disconnect monitoring, focus cancellation, copyable menu diagnostics, AT-SPI ambiguity and cycle rejection.

Validation checklist: run Validate extension; install RPM on Fedora GNOME 51; verify LibreOffice native menu restoration on focus change and extension disable; test menu actions, submenu state, rapid focus switching, exporter termination, diagnostics, and AT-SPI opt-in. VS Code native Wayland menus remain unsupported in observed tests. No claim of runtime validation until these checks pass.
