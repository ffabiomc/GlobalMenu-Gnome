# 0.1.17 experimental release

- Serialized AT-SPI snapshots and validated action results.
- Reject cyclic ancestry and malformed accessibility state data.
- Separate skipped providers from unsuccessful discovery attempts.
- Translate diagnostic messages across twelve existing language catalogs.
- Guard menu restoration against recursive refresh and refresh AT-SPI after menu closure.

Validation pending: CI, Fedora GNOME 51, LibreOffice menu restoration, rapid focus changes, accessibility actions and translated diagnostics. Native Wayland VS Code and Chrome menu integration remains unresolved. No runtime compatibility claims are made for this release candidate.
