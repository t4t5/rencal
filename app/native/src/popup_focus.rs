//! Tab within a popover on macOS.
//!
//! NSH shows an anchored `Overlay` in a panel of its own, but 0.9's Tab only
//! accepts views of the main window, so it never leaves the field it's in.
//! 0.10 fixes that: remove this module (and its caller in `PopoverEditEvent.tsx`)
//! when upgrading, or Tab moves twice.

use dispatch2::DispatchQueue;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, NSObjectProtocol};
use objc2::{MainThreadMarker, Message};
use objc2_app_kit::{NSApplication, NSText, NSView, NSWindow};

/// Bounds the walk over a panel's views, should their links not come round.
const MAX_VIEWS: usize = 10_000;

/// Moves the focus to the next (or previous) stop of the popover that has it,
/// wrapping round; does nothing while no popover has it.
pub fn step(backward: bool) {
    DispatchQueue::main().exec_async(move || {
        if let Some(mtm) = MainThreadMarker::new() {
            step_on_main(mtm, backward);
        }
    });
}

fn step_on_main(mtm: MainThreadMarker, backward: bool) {
    // NSH's class for those panels: registered once the first one opens.
    let Some(panel_class) = AnyClass::get(c"NshPopupPanel") else {
        return;
    };
    // A popover can hold the focus without being the key window, as when the
    // app is in the background.
    let focused = NSApplication::sharedApplication(mtm)
        .windows()
        .into_iter()
        .filter(|window| window.isVisible() && window.isKindOfClass(panel_class))
        .filter_map(|panel| focused_view(&panel).map(|view| (panel, view)))
        .max_by_key(|(panel, _)| panel.isKeyWindow());
    let Some((panel, view)) = focused else {
        return;
    };
    // The panel only links its views when asked to.
    panel.recalculateKeyViewLoop();
    if let Some(stop) = next_stop(&view, backward) {
        panel.makeFirstResponder(Some(&stop));
    }
}

/// The view with the focus in `window`: for a single-line field that is the
/// field, not the editor the window lends it.
fn focused_view(window: &NSWindow) -> Option<Retained<NSView>> {
    let responder = window.firstResponder()?;
    if let Some(text) = responder.downcast_ref::<NSText>()
        && text.isFieldEditor()
        // SAFETY: a plain getter, on the main thread; the field it returns is retained.
        && let Some(delegate) = unsafe { text.delegate() }
    {
        let delegate: Retained<AnyObject> = delegate.into();
        return delegate.downcast::<NSView>().ok();
    }
    responder.downcast::<NSView>().ok()
}

/// The next view after `from` that takes the focus. The views around `from` are
/// passed over: a text view's clip view takes it only to hand it straight back.
fn next_stop(from: &NSView, backward: bool) -> Option<Retained<NSView>> {
    let mut at = from.retain();
    for _ in 0..MAX_VIEWS {
        // SAFETY: plain getters, on the main thread; the view they return is retained.
        let next = unsafe {
            if backward {
                at.previousKeyView()
            } else {
                at.nextKeyView()
            }
        }?;
        if &*next == from {
            return None;
        }
        if next.canBecomeKeyView() && !from.isDescendantOf(&next) && !next.isDescendantOf(from) {
            return Some(next);
        }
        at = next;
    }
    None
}
