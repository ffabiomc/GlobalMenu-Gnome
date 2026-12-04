Name:           globalmenu-gnome
Version:        0.1.20
Release:        1%{?dist}
Summary:        Experimental global application menu for GNOME Shell
License:        GPL-3.0-or-later
URL:            https://github.com/ffabiomc/GlobalMenu-Gnome
Source0:        %{name}-%{version}.tar.gz
BuildArch:      noarch
BuildRequires:  gettext
BuildRequires:  glib2
Requires:       gnome-shell >= 51
Requires:       gnome-shell < 52
Requires:       libdbusmenu

%description
Experimental macOS-inspired application menus and command search for GNOME Shell.

%prep
%autosetup

%build
glib-compile-schemas --strict extension/schemas
for file in po/*.po; do
    lang="$(basename "$file" .po)"
    mkdir -p "extension/locale/$lang/LC_MESSAGES"
    msgfmt --check -o "extension/locale/$lang/LC_MESSAGES/globalmenu@ffabiomc.github.io.mo" "$file"
done

%install
mkdir -p %{buildroot}%{_datadir}/gnome-shell/extensions/globalmenu@ffabiomc.github.io
cp -a extension/. %{buildroot}%{_datadir}/gnome-shell/extensions/globalmenu@ffabiomc.github.io/

%files
%license LICENSE
%{_datadir}/gnome-shell/extensions/globalmenu@ffabiomc.github.io/
