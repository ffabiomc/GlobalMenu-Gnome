# 0.1.21 — application compatibility

The Applications preferences page offers optional XWayland launcher management for the native VS Code RPM. It does not change the system desktop file, require root, terminate processes or automatically enable the persistent registrar.

Enable the persistent registrar in Compatibility, then use Applications → Visual Studio Code → Enable XWayland. Save work and exit VS Code completely before reopening it. If GNOME retains an old launcher, log out and back in.

Existing user launchers are preserved, including manually configured launchers. To migrate one, manually back it up outside the applications directory before enabling management. Restore removes only an unmodified GlobalMenu-managed launcher matching the current system original. If the original has changed after a package update, manual review is required.

## Validation

- Test enable and restore with no existing local launcher.
- Confirm an existing local launcher is never overwritten.
- Confirm changed managed launchers are not deleted.
- Confirm VS Code opens in XWayland from the GNOME icon after a complete exit.
- Verify real menu contents and commands with the persistent registrar.
- Confirm LibreOffice behavior is unchanged.

Only the native VS Code RPM is supported by this launcher manager. Chrome, Flatpak, ONLYOFFICE and egui integration are not included. Wayland-native menu export is not solved by this change.
