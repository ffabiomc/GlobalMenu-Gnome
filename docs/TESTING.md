# Experimental Fedora testing

Target: GNOME Shell 51 on Wayland. Runtime compatibility is not yet certified.

1. Run `gnome-shell --version` and confirm the target version.
2. Download the ZIP artifact from a successful Validate extension workflow run and extract the outer artifact archive if necessary.
3. Install the inner extension ZIP with `gnome-extensions install --force globalmenu-gnome.zip`.
4. Log out and back in, then run `gnome-extensions enable globalmenu@ffabiomc.github.io`.
5. Open preferences with `gnome-extensions prefs globalmenu@ffabiomc.github.io`.

## Acceptance checklist

- Enable and disable repeatedly; verify the original panel remains intact.
- Switch rapidly between applications and close windows during menu discovery.
- Verify real menu actions, disabled items, nested menus and HUD search.
- Check Super+Shift+Space and preference changes; test shortcut conflicts.
- Test GTK, Qt, LibreOffice, Firefox and applications without exported menus separately.
- Enable experimental AT-SPI only for a separate test; verify focus isolation and cancellation.
- Check narrow displays, multiple monitors, fullscreen, dark/light themes and Arabic RTL.
- Check logs with `journalctl --user -b -o cat | grep -i globalmenu`.

## Recovery

Run `gnome-extensions disable globalmenu@ffabiomc.github.io`. If necessary log out and back in. Do not disable GNOME extension version validation or run the extension as root.

Record GNOME version, distribution, session type, application version, provider and observed results. A green CI run verifies static checks and unit tests, not GNOME runtime behavior.
