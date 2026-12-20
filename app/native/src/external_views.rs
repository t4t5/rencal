//! View plugins: the NSH bundles of installed plugin views, each run in an
//! engine of its own by `rencal.plugin-view` (`plugin_view.rs`).

use std::path::{Component, Path, PathBuf};

use nsh_core::element::JsObject;

use crate::plugins;

#[derive(Clone, Debug, JsObject)]
pub struct ExternalView {
    /// `<plugin-id>/<view-id>`.
    pub id: String,
    pub plugin_id: String,
    pub name: String,
    /// The absolute path of the view's NSH bundle; `None` for a view with
    /// only a React script, which this renCal can't run.
    pub bundle: Option<String>,
}

#[derive(Clone, Debug, Default, JsObject)]
pub struct ExternalViewsSnapshot {
    pub views: Vec<ExternalView>,
}

fn scan_from(plugins_dir: &std::path::Path) -> ExternalViewsSnapshot {
    // Broken packages are reported with the theme snapshot's errors.
    let packages = plugins::scan_packages(plugins_dir, plugins::running_app_version().as_ref());
    let views = packages
        .packages
        .into_iter()
        .flat_map(|package| {
            package.views.into_iter().map(move |view| ExternalView {
                id: view.id,
                plugin_id: package.id.clone(),
                name: view.name,
                bundle: view.bundle.map(|path| path.to_string_lossy().into_owned()),
            })
        })
        .collect();
    ExternalViewsSnapshot { views }
}

pub fn scan() -> ExternalViewsSnapshot {
    plugins::plugins_dir()
        .map(|dir| scan_from(&dir))
        .unwrap_or_default()
}

/// The NSH bundle `bundle` of plugin `plugin_id`, if an installed view of it
/// declares that bundle: all `rencal.plugin-view` may load.
#[cfg_attr(not(any(target_os = "linux", target_os = "macos")), allow(dead_code))]
pub fn installed_bundle(plugin_id: &str, bundle: &str) -> Result<PathBuf, String> {
    let plugins_dir = plugins::plugins_dir().map_err(|err| err.to_string())?;
    installed_bundle_in(&plugins_dir, plugin_id, bundle)
}

fn installed_bundle_in(
    plugins_dir: &Path,
    plugin_id: &str,
    bundle: &str,
) -> Result<PathBuf, String> {
    let path = Path::new(bundle);
    // Lexical: a linked package's directory points outside `plugins_dir`.
    let mut id = Path::new(plugin_id).components();
    let one_name = matches!((id.next(), id.next()), (Some(Component::Normal(_)), None));
    let within = path
        .strip_prefix(plugins_dir.join(plugin_id))
        .is_ok_and(|rest| {
            rest.components().next().is_some()
                && rest
                    .components()
                    .all(|part| matches!(part, Component::Normal(_)))
        });
    if !one_name || !within {
        return Err(format!("{bundle} is not in plugin {plugin_id:?}'s package"));
    }
    let declared = scan_from(plugins_dir)
        .views
        .iter()
        .any(|view| view.plugin_id == plugin_id && view.bundle.as_deref() == Some(bundle));
    if !declared {
        return Err(format!(
            "no installed view of {plugin_id:?} has the bundle {bundle}"
        ));
    }
    Ok(path.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::{installed_bundle_in, scan_from};

    const MANIFEST: &str = r#"
id = "alice.board"
name = "Board"
description = "A board view"
min_rencal_version = "0.8.0"

[[contributes.views]]
id = "board"
name = "Board"
script = "dist/board.js"
bundle = "dist/board.nsh.js"
"#;

    #[test]
    fn scans_installed_view_bundles() {
        let temp = tempfile::tempdir().unwrap();
        let package = temp.path().join("alice.board");
        std::fs::create_dir_all(package.join("dist")).unwrap();
        std::fs::write(package.join("rencal-plugin.toml"), MANIFEST).unwrap();
        std::fs::write(package.join("dist/board.nsh.js"), "mount(() => null)").unwrap();

        let snapshot = scan_from(temp.path());

        assert_eq!(snapshot.views.len(), 1);
        let view = &snapshot.views[0];
        assert_eq!(view.id, "alice.board/board");
        assert_eq!(view.plugin_id, "alice.board");
        let bundle = package.join("dist/board.nsh.js");
        assert_eq!(view.bundle.as_deref(), Some(bundle.to_str().unwrap()));
    }

    #[test]
    fn keeps_react_only_views_without_a_bundle() {
        let temp = tempfile::tempdir().unwrap();
        let package = temp.path().join("alice.board");
        std::fs::create_dir_all(&package).unwrap();
        let manifest = MANIFEST.replace("bundle = \"dist/board.nsh.js\"\n", "");
        std::fs::write(package.join("rencal-plugin.toml"), manifest).unwrap();

        let snapshot = scan_from(temp.path());

        assert_eq!(snapshot.views.len(), 1);
        assert!(snapshot.views[0].bundle.is_none());
    }

    #[test]
    fn skips_packages_with_a_missing_bundle() {
        let temp = tempfile::tempdir().unwrap();
        let package = temp.path().join("alice.board");
        std::fs::create_dir_all(&package).unwrap();
        std::fs::write(package.join("rencal-plugin.toml"), MANIFEST).unwrap();

        assert!(scan_from(temp.path()).views.is_empty());
    }

    #[test]
    fn loads_only_bundles_installed_views_declare() {
        let temp = tempfile::tempdir().unwrap();
        let package = temp.path().join("alice.board");
        std::fs::create_dir_all(package.join("dist")).unwrap();
        std::fs::write(package.join("rencal-plugin.toml"), MANIFEST).unwrap();
        std::fs::write(package.join("dist/board.nsh.js"), "mount(() => null)").unwrap();
        std::fs::write(package.join("dist/other.nsh.js"), "mount(() => null)").unwrap();
        let outside = temp.path().join("outside.js");
        std::fs::write(&outside, "").unwrap();
        let path = |path: &std::path::Path| path.to_str().unwrap().to_owned();
        let bundle = path(&package.join("dist/board.nsh.js"));

        let found = installed_bundle_in(temp.path(), "alice.board", &bundle).unwrap();
        assert_eq!(found, package.join("dist/board.nsh.js"));

        // Undeclared, under another plugin's id, outside, or climbing out.
        let refused = [
            ("alice.board", path(&package.join("dist/other.nsh.js"))),
            ("bob.board", bundle.clone()),
            ("alice.board", path(&outside)),
            ("alice.board", path(&package.join("dist/../../outside.js"))),
            ("..", path(&temp.path().join("../outside.js"))),
            ("alice.board/dist", bundle.clone()),
            ("alice.board", "dist/board.nsh.js".to_owned()),
        ];
        for (plugin_id, bundle) in refused {
            assert!(
                installed_bundle_in(temp.path(), plugin_id, &bundle).is_err(),
                "{plugin_id} {bundle}"
            );
        }
    }
}
