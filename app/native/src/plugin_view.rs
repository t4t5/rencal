//! `rencal.plugin-view`: a view plugin's NSH bundle, run in an engine of its
//! own (a nested `AppView`), so the plugin shares no module state, signals or
//! globals with renCal and can only do what [`plugin_capabilities`] grants.
//!
//! NSH 0.10.1 serves every engine the process's UI sets and the app's native
//! components, with no capability over them. So the plugin's engine gets
//! `rencal/native` with every export but [`PLUGIN_EXPORTS`] in place of
//! null, `rencal.plugin-view` refuses to nest, and `source` only loads the
//! bundle of an installed view.
//!
//! The app talks to it through props and events. `source` loads the bundle,
//! and every other prop goes to the plugin as a host event of its name
//! (`host.on("context", ...)`). The plugin's `host.call("rencal.<name>", data)`
//! comes back as an `onRequest` event with `{ name, data }`. `../sdk` is the
//! plugin's side of this, and `../sdk/protocol.ts` what crosses.

use std::collections::BTreeMap;
use std::io::Read;
use std::path::Path;
use std::rc::Rc;
use std::sync::{Arc, OnceLock};

use nsh_core::JsonValue;
use nsh_core::access::Capabilities;
use nsh_core::element::Registry;
use nsh_core::host_channel::ModuleFake;
use nsh_core::storage::StorageChange;
use nsh_engine::{Policy, StorageBackend};
#[cfg(target_os = "linux")]
use nsh_platform_linux as platform;
#[cfg(target_os = "macos")]
use nsh_platform_macos as platform;
use platform::{
    AppOptions, AppView, AssetBase, Bundle, ComponentContext, Components, NativeComponent,
};
use serde_json::json;

const COMPONENT: &str = "rencal.plugin-view";

/// renCal's UI set (`lib.rs`).
const NATIVE: &str = "rencal/native";

/// The exports of `rencal/native` a plugin's engine keeps: pure lookups the
/// SDK's Temporal runs on (`platform/native-zones.ts`).
const PLUGIN_EXPORTS: &[&str] = &["Zones"];

/// What the SDK asks of renCal; anything else is refused by the sandbox.
const REQUESTS: &[&str] = &[
    "goToDate",
    "openEvent",
    "holdRange",
    "saveSession",
    "requestCopy",
];

/// A view plugin's sandbox, whatever its bundle declares: renCal's host calls
/// only; no network, clipboard, files, processes or windows.
fn plugin_capabilities() -> Capabilities {
    Capabilities::from_json(&json!({ "host": ["rencal.*"] }))
        .expect("the plugin capabilities are valid")
}

/// Keeps `nsh/storage` off disk for view plugins; session state goes through
/// `saveSession` in memory.
struct RefusedStorage;

impl StorageBackend for RefusedStorage {
    fn load(&self) -> Result<BTreeMap<String, String>, String> {
        Ok(BTreeMap::new())
    }

    fn write(&self, _change: StorageChange) -> Result<(), String> {
        Err("storage is not available to view plugins".to_owned())
    }
}

/// Reads a plugin bundle up to [`crate::plugins::installer::SCRIPT_FILE_LIMIT`].
fn read_bundle(path: &Path) -> Result<String, String> {
    let limit = crate::plugins::installer::SCRIPT_FILE_LIMIT;
    let file = std::fs::File::open(path).map_err(|err| err.to_string())?;
    let metadata = file.metadata().map_err(|err| err.to_string())?;
    if !metadata.is_file() {
        return Err("bundle is not a regular file".to_owned());
    }
    let mut bytes = Vec::new();
    file.take((limit + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|err| err.to_string())?;
    if bytes.len() > limit {
        return Err(format!("bundle exceeds the {limit} byte limit"));
    }
    String::from_utf8(bytes).map_err(|err| err.to_string())
}

/// The exports of `registry` a JS engine serves, by name: as `nsh-js` lists
/// them (`registry_exports`).
fn exports(registry: &Registry) -> Vec<String> {
    let modules = registry.module_specs();
    let mut names: Vec<String> = registry
        .specs()
        .iter()
        .map(|spec| spec.export.clone())
        .collect();
    for module in &modules {
        if module.flat {
            let functions = module.functions.iter().filter(|f| !f.getter);
            names.extend(functions.map(|f| f.name.to_owned()));
            names.extend(module.constants.iter().map(|c| c.name.to_owned()));
        } else {
            names.push(module.name.to_owned());
        }
        if module.default {
            names.push("default".to_owned());
        }
    }
    let classes = registry.class_specs();
    names.extend(
        classes
            .iter()
            .filter(|c| !c.def.interface)
            .map(|c| c.name.to_owned()),
    );
    let (values, _) = registry.reexports();
    names.extend(
        values
            .iter()
            .chain(registry.native_value_names())
            .map(|v| (*v).to_owned()),
    );
    names.sort();
    names.dedup();
    names
}

/// The exports of `rencal/native` and its submodules a plugin's engine gets
/// as null, by specifier: all but [`PLUGIN_EXPORTS`], so one added later is
/// closed to plugins too.
fn blocked_exports() -> &'static [(&'static str, String)] {
    static BLOCKED: OnceLock<Vec<(&'static str, String)>> = OnceLock::new();
    BLOCKED.get_or_init(|| {
        let registry = crate::registry();
        let mut blocked = Vec::new();
        for set in registry.sets() {
            let specifier = set.specifier().unwrap_or(NATIVE);
            let kept =
                |name: &String| specifier == NATIVE && PLUGIN_EXPORTS.contains(&name.as_str());
            blocked.extend(
                exports(set)
                    .into_iter()
                    .filter(|name| !kept(name))
                    .map(|name| (specifier, name)),
            );
        }
        blocked
    })
}

/// Registers the component; `lib.rs`'s `#[native_components(..)]` calls it.
pub fn register(components: &Components) {
    components.register(
        COMPONENT,
        Rc::new(|context| Box::new(PluginView::new(context)) as Box<dyn NativeComponent>),
    );
}

struct PluginView {
    view: Rc<AppView>,
    /// The bundle running, to load it once.
    source: Option<JsonValue>,
    /// Each prop's last value: sent as it changes once a bundle runs, and all
    /// at once to a bundle as it loads.
    events: Vec<(String, JsonValue)>,
}

impl PluginView {
    fn new(context: ComponentContext) -> Self {
        let options = AppOptions {
            storage: Some(Arc::new(RefusedStorage)),
            ..AppOptions::default()
        };
        #[cfg(target_os = "linux")]
        let view = AppView::new(options);
        #[cfg(target_os = "macos")]
        let view = AppView::new(
            platform::objc2::MainThreadMarker::new()
                .expect("components are made on the main thread"),
            options,
        );
        // Every `AppView` gets the app's components, this one's included.
        view.register_component(
            COMPONENT,
            Rc::new(|_| Box::new(Refused::new()) as Box<dyn NativeComponent>),
        );
        let host = view.host();
        for (specifier, export) in blocked_exports() {
            host.fake_module_export(
                *specifier,
                export.clone(),
                ModuleFake::Value(JsonValue::Null),
            );
        }
        for request in REQUESTS {
            let context = context.clone();
            host.handle(format!("rencal.{request}"), move |call| {
                let data = call.data().clone();
                context.emit("request", json!({ "name": request, "data": data }));
                call.resolve(JsonValue::Null);
            });
        }
        Self {
            view,
            source: None,
            events: Vec::new(),
        }
    }

    fn load(&mut self, source: &JsonValue) {
        if self.source.as_ref() == Some(source) {
            return;
        }
        let (Some(bundle), Some(plugin_id)) = (
            source.get("bundle").and_then(JsonValue::as_str),
            source.get("pluginId").and_then(JsonValue::as_str),
        ) else {
            log::warn!("{COMPONENT}: `source` needs `bundle` and `pluginId`");
            return;
        };
        let path = match crate::external_views::installed_bundle(plugin_id, bundle) {
            Ok(path) => path,
            Err(err) => {
                log::warn!("{COMPONENT}: refused `source`: {err}");
                return;
            }
        };
        let code = match read_bundle(&path) {
            Ok(code) => code,
            Err(err) => {
                log::warn!("{COMPONENT}: could not read {bundle}: {err}");
                return;
            }
        };
        let capabilities = plugin_capabilities();
        let bundle = Bundle::source(code)
            .with_app_id(Some(&format!("org.ren.rencal.plugin.{plugin_id}")))
            .with_policy(Policy {
                declared: Some(capabilities.clone()),
                granted: Some(capabilities),
                ..Policy::default()
            });
        // What `nsh build` wrote next to the bundle: `assets/`.
        let assets = path
            .parent()
            .map(|dir| AssetBase::Directory(dir.join("assets")));
        self.view.set_asset_base(assets);
        self.view.load(bundle.into());
        self.source = Some(source.clone());
        for (name, data) in &self.events {
            self.deliver(name, data.clone());
        }
    }

    fn send(&mut self, name: &str, data: JsonValue) {
        match self.events.iter_mut().find(|(event, _)| event == name) {
            Some((_, last)) => *last = data.clone(),
            None => self.events.push((name.to_owned(), data.clone())),
        }
        if self.source.is_some() {
            self.deliver(name, data);
        }
    }

    fn deliver(&self, name: &str, data: JsonValue) {
        if let Err(err) = self.view.host().send(name, data) {
            log::warn!("{COMPONENT}: could not send `{name}`: {err}");
        }
    }
}

impl NativeComponent for PluginView {
    #[cfg(target_os = "linux")]
    fn widget(&self) -> platform::gtk4::Widget {
        self.view.widget()
    }

    #[cfg(target_os = "macos")]
    fn view(&self) -> platform::objc2::rc::Retained<platform::objc2_app_kit::NSView> {
        self.view.view()
    }

    fn set_prop(&mut self, name: &str, value: Option<&JsonValue>) {
        let value = value.cloned().unwrap_or(JsonValue::Null);
        match name {
            "source" => self.load(&value),
            _ => self.send(name, value),
        }
    }
}

impl Drop for PluginView {
    fn drop(&mut self) {
        self.view.stop();
    }
}

/// `rencal.plugin-view` inside a plugin's engine: an empty view.
struct Refused {
    #[cfg(target_os = "linux")]
    widget: platform::gtk4::Widget,
    #[cfg(target_os = "macos")]
    view: platform::objc2::rc::Retained<platform::objc2_app_kit::NSView>,
}

impl Refused {
    fn new() -> Self {
        log::warn!("{COMPONENT}: a view plugin can't run another");
        Self {
            #[cfg(target_os = "linux")]
            widget: platform::gtk4::Box::default().into(),
            #[cfg(target_os = "macos")]
            view: platform::objc2_app_kit::NSView::new(
                platform::objc2::MainThreadMarker::new()
                    .expect("components are made on the main thread"),
            ),
        }
    }
}

impl NativeComponent for Refused {
    #[cfg(target_os = "linux")]
    fn widget(&self) -> platform::gtk4::Widget {
        self.widget.clone()
    }

    #[cfg(target_os = "macos")]
    fn view(&self) -> platform::objc2::rc::Retained<platform::objc2_app_kit::NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&JsonValue>) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plugins_keep_only_the_zones_of_rencal_native() {
        let all = exports(&crate::registry());
        let blocked: Vec<&str> = blocked_exports()
            .iter()
            .filter(|(specifier, _)| *specifier == NATIVE)
            .map(|(_, name)| name.as_str())
            .collect();
        assert!(all.iter().any(|name| name == "Zones"));
        assert!(!blocked.contains(&"Zones"));
        for name in [
            "Backend", "Caldir", "Config", "Platform", "Plugins", "Themes", "Views",
        ] {
            assert!(blocked.contains(&name), "{name}");
        }
        assert_eq!(blocked.len() + PLUGIN_EXPORTS.len(), all.len());
    }

    #[test]
    fn plugin_sandbox_denies_clipboard_and_persistent_storage() {
        let caps = plugin_capabilities();
        assert!(!caps.clipboard);
        assert!(caps.host.iter().any(|pattern| pattern == "rencal.*"));

        let storage = RefusedStorage;
        assert!(storage.load().unwrap().is_empty());
        assert!(
            storage
                .write(StorageChange::Set("k".into(), "v".into()))
                .is_err()
        );
    }

    #[test]
    fn read_bundle_enforces_script_size_limit() {
        let temp = tempfile::tempdir().unwrap();
        let ok = temp.path().join("ok.js");
        std::fs::write(&ok, "mount(() => null)").unwrap();
        assert_eq!(read_bundle(&ok).unwrap(), "mount(() => null)");

        let huge = temp.path().join("huge.js");
        std::fs::write(
            &huge,
            vec![b'a'; crate::plugins::installer::SCRIPT_FILE_LIMIT + 1],
        )
        .unwrap();
        assert!(read_bundle(&huge).is_err());
    }
}
