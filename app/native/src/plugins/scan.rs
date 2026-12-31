//! Read installed packages and local checkouts without starting a plugin.

use std::path::{Path, PathBuf};

use semver::Version;

use super::{Appearance, ICON_FILE_LIMIT, MANIFEST_FILE, PluginError, validate_manifest};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ScannedTheme {
    pub id: String,
    pub name: String,
    pub css: String,
    pub appearance: Appearance,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ScannedProvider {
    pub slug: String,
    pub name: String,
    pub icon: Option<PathBuf>,
    /// `bin/caldir-provider-<slug>` when the package ships one. Local
    /// checkouts may leave it out and use the binary on `PATH`.
    pub binary: Option<PathBuf>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ScannedView {
    /// `<package-id>/<view-id>`.
    pub id: String,
    pub name: String,
    /// The view's NSH bundle; `None` for a view with only a React script,
    /// which this renCal can't run.
    pub bundle: Option<PathBuf>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ScannedPackage {
    pub id: String,
    pub name: String,
    pub description: String,
    pub themes: Vec<ScannedTheme>,
    pub providers: Vec<ScannedProvider>,
    pub views: Vec<ScannedView>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PackageScanError {
    pub package: String,
    pub message: String,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct PackageScan {
    pub packages: Vec<ScannedPackage>,
    pub errors: Vec<PackageScanError>,
}

/// Scan every immediate child directory as one installed plugin package.
pub fn scan_packages(root: &Path, app_version: Option<&Version>) -> PackageScan {
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return PackageScan::default();
        }
        Err(error) => {
            return PackageScan {
                packages: Vec::new(),
                errors: vec![PackageScanError {
                    package: root.display().to_string(),
                    message: format!("could not scan plugin directory: {error}"),
                }],
            };
        }
    };

    let mut directories: Vec<_> = entries
        .flatten()
        .filter(|entry| {
            entry.path().is_dir() && !entry.file_name().to_string_lossy().starts_with('.')
        })
        .collect();
    directories.sort_by_key(std::fs::DirEntry::file_name);

    let mut scan = PackageScan::default();
    for entry in directories {
        let directory = entry.path();
        let package = entry.file_name().to_string_lossy().into_owned();
        match scan_package(&directory, &package, app_version) {
            Ok(installed) => scan.packages.push(installed),
            Err(error) => scan.errors.push(PackageScanError {
                package,
                message: error.to_string(),
            }),
        }
    }
    scan
}

fn scan_package(
    directory: &Path,
    directory_name: &str,
    app_version: Option<&Version>,
) -> Result<ScannedPackage, PluginError> {
    let manifest_path = directory.join(MANIFEST_FILE);
    let contents = std::fs::read_to_string(&manifest_path).map_err(|error| {
        PluginError::new(format!(
            "could not read {}: {error}",
            manifest_path.display()
        ))
    })?;
    let manifest = validate_manifest(&contents, app_version)?;
    if manifest.id != directory_name {
        return Err(PluginError::new(format!(
            "manifest id {:?} does not match package directory {directory_name:?}",
            manifest.id
        )));
    }

    let read = |path: &str| {
        let path = directory.join(path);
        std::fs::read_to_string(&path).map_err(|error| {
            PluginError::new(format!("could not read {}: {error}", path.display()))
        })
    };

    let mut themes = Vec::with_capacity(manifest.contributes.themes.len());
    for theme in manifest.contributes.themes {
        let css = read(&theme.css)?;
        themes.push(ScannedTheme {
            id: format!("{}/{}", manifest.id, theme.id),
            name: theme.name,
            css,
            appearance: theme.appearance.into(),
        });
    }

    let providers = manifest
        .contributes
        .providers
        .iter()
        .map(|provider| {
            let binary = provider_binary_path(directory, &provider.slug);
            ScannedProvider {
                slug: provider.slug.clone(),
                name: provider.name.clone(),
                icon: provider.icon.as_ref().map(|icon| directory.join(icon)),
                binary: binary.is_file().then_some(binary),
            }
        })
        .collect();

    let mut views = Vec::with_capacity(manifest.contributes.views.len());
    for view in manifest.contributes.views {
        let bundle = match &view.bundle {
            Some(path) => {
                let path = directory.join(path);
                if !path.is_file() {
                    return Err(PluginError::new(format!(
                        "could not read {}: no such file",
                        path.display()
                    )));
                }
                Some(path)
            }
            None => None,
        };
        views.push(ScannedView {
            id: format!("{}/{}", manifest.id, view.id),
            name: view.name,
            bundle,
        });
    }

    Ok(ScannedPackage {
        id: manifest.id,
        name: manifest.name,
        description: manifest.description,
        themes,
        providers,
        views,
    })
}

pub(super) fn provider_binary_path(package: &Path, slug: &str) -> PathBuf {
    package.join("bin").join(format!("caldir-provider-{slug}"))
}

/// The `bin/` directories of `packages`, scanned from `root`, that ship a
/// provider binary for renCal to register.
pub fn provider_dirs<'a>(
    root: &Path,
    packages: &'a [ScannedPackage],
) -> Vec<(&'a ScannedPackage, PathBuf)> {
    packages
        .iter()
        .filter(|package| {
            package
                .providers
                .iter()
                .any(|provider| provider.binary.is_some())
        })
        .map(|package| (package, root.join(&package.id).join("bin")))
        .collect()
}

/// A provider icon as a `data:` URL for an `<img>`, which keeps any script in
/// the SVG inert. Local checkouts skip the installer, so its checks run again.
pub fn provider_icon_data_url(path: &Path) -> Option<String> {
    use base64::Engine;
    use std::io::Read;

    let mut bytes = Vec::new();
    std::fs::File::open(path)
        .ok()?
        .take(ICON_FILE_LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() <= ICON_FILE_LIMIT && is_svg(&bytes)).then(|| {
        format!(
            "data:image/svg+xml;base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        )
    })
}

/// Well-formed XML whose root element is `svg`.
pub(super) fn is_svg(bytes: &[u8]) -> bool {
    use quick_xml::events::Event;

    let mut reader = quick_xml::Reader::from_reader(bytes);
    let mut root = None;
    loop {
        match reader.read_event() {
            Ok(Event::Start(element) | Event::Empty(element)) if root.is_none() => {
                root = Some(element.local_name().as_ref() == b"svg");
            }
            Ok(Event::Eof) => return root == Some(true),
            Ok(_) => {}
            Err(_) => return false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plugins::validate_manifest_owner;

    const MANIFEST: &str = r#"
id = "alice.dusk"
name = "Dusk"
description = "A quiet theme"
min_rencal_version = "0.8.0"

[[contributes.themes]]
id = "dark"
name = "Dusk Dark"
css = "themes/dark.css"
appearance = "dark"
"#;

    #[test]
    fn validates_manifest_ids_versions_owner_and_paths() {
        let manifest = validate_manifest(MANIFEST, Some(&Version::new(0, 9, 0))).unwrap();
        assert_eq!(manifest.id, "alice.dusk");
        assert!(validate_manifest_owner(&manifest, "Alice").is_ok());
        assert!(validate_manifest_owner(&manifest, "bob").is_err());

        for (from, to) in [
            ("alice.dusk", "Alice.dusk"),
            ("alice.dusk", "rencal.dusk"),
            ("id = \"dark\"", "id = \"Dark\""),
            ("themes/dark.css", "../dark.css"),
            ("themes/dark.css", "/dark.css"),
            ("themes/dark.css", "themes\\dark.css"),
        ] {
            assert!(
                validate_manifest(&MANIFEST.replacen(from, to, 1), None).is_err(),
                "expected replacement {from:?} -> {to:?} to be rejected"
            );
        }
    }

    #[test]
    fn rejects_incompatible_and_unsupported_packages() {
        let incompatible = validate_manifest(MANIFEST, Some(&Version::new(0, 7, 9)))
            .unwrap_err()
            .to_string();
        assert!(incompatible.contains("requires renCal 0.8.0"));

        let mixed = format!("{MANIFEST}\n[app]\nmain = \"main.js\"\n");
        let error = validate_manifest(&mixed, None).unwrap_err().to_string();
        assert!(error.contains("unsupported package contribution \"app\""));

        let unsupported_kind = format!("{MANIFEST}\n[contributes.icons]\n");
        let error = validate_manifest(&unsupported_kind, None)
            .unwrap_err()
            .to_string();
        assert!(error.contains("unsupported package contribution \"contributes.icons\""));
    }

    #[test]
    fn tolerates_future_metadata_and_reports_newer_version_first() {
        let with_future_metadata = MANIFEST
            .replacen(
                "name = \"Dusk\"",
                "name = \"Dusk\"\nhomepage = \"https://example.com\"\nlicense = \"MIT\"",
                1,
            )
            .replacen(
                "appearance = \"dark\"",
                "appearance = \"dark\"\npreview = \"themes/dark.png\"",
                1,
            );
        assert!(validate_manifest(&with_future_metadata, None).is_ok());

        let from_newer_rencal = MANIFEST.replacen("0.8.0", "9.0.0", 1).replacen(
            "appearance = \"dark\"",
            "appearance = \"adaptive\"",
            1,
        );
        let error = validate_manifest(&from_newer_rencal, Some(&Version::new(0, 9, 0)))
            .unwrap_err()
            .to_string();
        assert!(error.contains("requires renCal 9.0.0"), "{error}");
    }

    #[test]
    fn scan_keeps_valid_packages_when_another_is_invalid() {
        let temp = tempfile::tempdir().unwrap();
        let valid = temp.path().join("alice.dusk");
        std::fs::create_dir_all(valid.join("themes")).unwrap();
        std::fs::write(valid.join(MANIFEST_FILE), MANIFEST).unwrap();
        std::fs::write(valid.join("themes/dark.css"), "--background: #111;").unwrap();

        let invalid = temp.path().join("bob.broken");
        std::fs::create_dir_all(&invalid).unwrap();
        std::fs::write(invalid.join(MANIFEST_FILE), "not toml").unwrap();

        let scan = scan_packages(temp.path(), Some(&Version::new(0, 9, 0)));
        assert_eq!(scan.packages.len(), 1);
        assert_eq!(scan.packages[0].themes[0].id, "alice.dusk/dark");
        assert_eq!(scan.packages[0].themes[0].appearance, Appearance::Dark);
        assert_eq!(scan.errors.len(), 1);
        assert_eq!(scan.errors[0].package, "bob.broken");
    }

    const PROVIDER_MANIFEST: &str = r#"
id = "alice.tuta"
name = "Tuta"
description = "Sync Tuta calendars"
min_rencal_version = "0.8.0"

[[contributes.providers]]
slug = "tuta"
name = "Tuta"
icon = "icons/tuta.svg"
bin = "caldir-provider-tuta-{target}.tar.gz"
"#;

    #[test]
    fn scan_reports_provider_binaries_without_requiring_them() {
        let temp = tempfile::tempdir().unwrap();
        let package = temp.path().join("alice.tuta");
        std::fs::create_dir_all(&package).unwrap();
        std::fs::write(package.join(MANIFEST_FILE), PROVIDER_MANIFEST).unwrap();

        // A local checkout without bin/ contributes the name and icon only.
        let scan = scan_packages(temp.path(), None);
        assert!(scan.errors.is_empty(), "{:?}", scan.errors);
        let provider = &scan.packages[0].providers[0];
        assert_eq!(provider.slug, "tuta");
        assert_eq!(provider.name, "Tuta");
        assert_eq!(provider.icon, Some(package.join("icons/tuta.svg")));
        assert_eq!(provider.binary, None);

        let binary = package.join("bin/caldir-provider-tuta");
        std::fs::create_dir_all(binary.parent().unwrap()).unwrap();
        std::fs::write(&binary, "#!/bin/sh\n").unwrap();
        let scan = scan_packages(temp.path(), None);
        assert_eq!(scan.packages[0].providers[0].binary, Some(binary));
    }

    fn write_provider_package(root: &Path, id: &str, providers: &[(&str, bool)]) {
        let package = root.join(id);
        std::fs::create_dir_all(package.join("bin")).unwrap();
        let mut manifest = format!(
            "id = \"{id}\"\nname = \"{id}\"\ndescription = \"Providers\"\n\
             min_rencal_version = \"0.8.0\"\n"
        );
        for (slug, shipped) in providers {
            manifest.push_str(&format!(
                "[[contributes.providers]]\nslug = \"{slug}\"\nname = \"{slug}\"\n\
                 bin = \"caldir-provider-{slug}-{{target}}.tar.gz\"\n"
            ));
            if *shipped {
                std::fs::write(provider_binary_path(&package, slug), "").unwrap();
            }
        }
        std::fs::write(package.join(MANIFEST_FILE), manifest).unwrap();
    }

    #[test]
    fn provider_dirs_lists_packages_that_ship_a_binary() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        write_provider_package(root, "alice.tuta", &[("tuta", true)]);
        // Only declared, not shipped: the binary comes from PATH.
        write_provider_package(root, "bob.local", &[("local", false)]);
        write_provider_package(
            root,
            "carol.partial",
            &[("partial", true), ("local", false)],
        );

        let packages = scan_packages(root, None).packages;
        let dirs: Vec<_> = provider_dirs(root, &packages)
            .into_iter()
            .map(|(package, dir)| (package.id.as_str(), dir))
            .collect();
        assert_eq!(
            dirs,
            [
                ("alice.tuta", root.join("alice.tuta/bin")),
                ("carol.partial", root.join("carol.partial/bin"))
            ]
        );
    }

    #[test]
    fn provider_icons_become_svg_data_urls() {
        let temp = tempfile::tempdir().unwrap();
        let icon = temp.path().join("tuta.svg");
        let svg = r#"<svg xmlns="http://www.w3.org/2000/svg"/>"#;

        std::fs::write(&icon, svg).unwrap();
        assert_eq!(
            provider_icon_data_url(&icon).unwrap(),
            "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4="
        );

        for contents in [
            "<html></html>".to_owned(),
            format!("{svg}{}", " ".repeat(64 * 1024)),
        ] {
            std::fs::write(&icon, contents).unwrap();
            assert_eq!(provider_icon_data_url(&icon), None);
        }
        assert_eq!(
            provider_icon_data_url(&temp.path().join("missing.svg")),
            None
        );
    }

    #[cfg(unix)]
    #[test]
    fn scan_follows_symlinked_package_directories() {
        use std::os::unix::fs::symlink;

        let temp = tempfile::tempdir().unwrap();
        let plugins = temp.path().join("plugins");
        let checkout = temp.path().join("checkout");
        std::fs::create_dir_all(checkout.join("themes")).unwrap();
        std::fs::write(checkout.join(MANIFEST_FILE), MANIFEST).unwrap();
        std::fs::write(checkout.join("themes/dark.css"), "--background: #111;").unwrap();
        std::fs::create_dir(&plugins).unwrap();
        symlink(&checkout, plugins.join("alice.dusk")).unwrap();

        let scan = scan_packages(&plugins, Some(&Version::new(0, 9, 0)));

        assert!(scan.errors.is_empty(), "{:?}", scan.errors);
        assert_eq!(scan.packages.len(), 1);
        assert_eq!(scan.packages[0].id, "alice.dusk");
        assert_eq!(scan.packages[0].themes[0].id, "alice.dusk/dark");
    }
}
