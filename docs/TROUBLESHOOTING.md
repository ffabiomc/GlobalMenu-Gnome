# Troubleshooting

Check `gnome-shell --version` and `echo $XDG_SESSION_TYPE` before installing. The current target is GNOME 51.

Inspect extension status:

```sh
gnome-extensions info globalmenu@ffabiomc.github.io
journalctl --user -b -o cat | grep -i globalmenu
```

Provider diagnostics use debug-level messages, which may not appear with the default logging configuration. No menu labels, window titles or command arguments are intentionally logged by these diagnostics.

If menus are absent, test another application. Native GTK and DBusMenu exports are not universal; AT-SPI is optional and experimental. Do not disable GNOME version checks or run the shell as root.

Report the distribution, GNOME version, session type, application and version, expected behavior, actual behavior and relevant sanitized error messages. Remove private data before sharing logs.

To recover, disable the extension with `gnome-extensions disable globalmenu@ffabiomc.github.io` and log out if necessary.
