//! Keeps popovers closed until the compositor shows their window.
//!
//! Closing renCal on a tiling compositor only hides its window. When it shows
//! again, NSH reopens its tooltips and popovers in the `after-paint` of the
//! first frame. Hyprland shows the window once the GPU finished that frame, and
//! never places a popup asked for before. GDK blocks the main thread until the
//! popup is placed, so the app froze.
//!
//! So the first frame's `after-paint` stops here, before NSH hears it. GDK
//! draws the next one only after the compositor showed the first. Remove this
//! once NSH waits for that itself (`wait` in nsh-platform-linux's `popup.rs`).

use std::cell::Cell;
use std::rc::Rc;

use nsh_platform_linux::gtk4::{self as gtk, gdk, prelude::*};

/// Watches every window, present and future. NSH calls this for each view.
pub fn install() {
    thread_local! {
        static INSTALLED: Cell<bool> = const { Cell::new(false) };
    }
    let wayland = gdk::Display::default().is_some_and(|display| display.backend().is_wayland());
    if !wayland || INSTALLED.replace(true) {
        return;
    }
    let windows = gtk::Window::toplevels();
    for index in 0..windows.n_items() {
        windows.item(index).and_downcast_ref().map(watch);
    }
    windows.connect_items_changed(|windows, start, _, added| {
        for index in start..start + added {
            windows.item(index).and_downcast_ref().map(watch);
        }
    });
}

fn watch(window: &gtk::Window) {
    // The frame the window mapped in, until it painted one since.
    let mapped_in = Rc::new(Cell::new(None));

    // NSH listens from when the window maps. Connected earlier, this runs first.
    let hold = {
        let mapped_in = mapped_in.clone();
        move |window: &gtk::Window| {
            let Some(clock) = window.frame_clock() else {
                return;
            };
            let (window, mapped_in) = (window.downgrade(), mapped_in.clone());
            clock.connect_after_paint(move |clock| {
                let (Some(window), Some(frame)) = (window.upgrade(), mapped_in.get()) else {
                    return;
                };
                let configured = window.surface().is_some_and(|surface| surface.is_mapped());
                if clock.frame_counter() == frame || !configured {
                    return;
                }
                mapped_in.set(None);
                clock.stop_signal_emission_by_name("after-paint");
                window.queue_draw();
            });
        }
    };
    if window.is_realized() {
        hold(window);
    }
    window.connect_realize(hold);
    window.connect_map(move |window| {
        mapped_in.set(window.frame_clock().map(|clock| clock.frame_counter()));
    });
}
