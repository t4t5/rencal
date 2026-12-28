# GTK for Blood

A small MIT-licensed Linux desktop package for Blood 0.0.24 and GTK 4.14+. It has no calendar dependencies. A Blood program owns the model and consumes actions synchronously on the GTK main thread. The bridge copies strings and owns GTK widgets, Pango layouts, Cairo surfaces, subprocesses, and file monitors. No pointer to a Blood object survives an FFI call.

Copy this directory to a Blood workspace as the `gtk` member. In the consuming package add `Dep { name: "gtk", allow_ffi: true, caps: [] }`. Use a Clang toolchain with GTK 4 and Fontconfig development files and pkg-config. From the workspace root run the following command.

```sh
BLOOD_GTK_CC=clang BLOOD_CC="$PWD/gtk/cc.sh" blood build hello.main -o hello-bin
```

A complete `hello/main.blood` looks like this.

```blood
namespace hello

pub fn main() {
    provide { gtk.Ui } {
        if gtk.Ui.init("org.example.Hello")==0 { return }
        gtk.Ui.window("main","Hello",360,180)
        gtk.Ui.add("main","button","close","Close","","quit",-1,-1)
        gtk.Ui.show("main")
        while gtk.next_action()!="quit" {}
        gtk.Ui.close("main")
    }
}
```

The first window is the application window. Further windows are transient and modal. Give live controls distinct IDs. Empty IDs are allowed for widgets you will never look up. Use `add(parent, kind, id, text, css_class, action, width, height)`. A negative size expands with its absolute value as a minimum. A zero requests the natural size. Containers take the child spacing as decimal text. Select items are newline-separated. Read entries, checkbox state and zero-based select indices with `gtk.value(id)`.

The bridge supports rows, columns, scrollers, native buttons and icons, labels, inputs, date pickers, multiline and password fields, dropdowns, checkboxes, and custom canvases. For a canvas, call `begin`, issue `rect`, `text` and `hit` commands in logical pixels, then `finish`. A height of zero uses the allocated height. Repaint on `resize`. Hit regions are ordered back to front. A drag reports its topmost source action and the underlying start and end actions separated by spaces. Use action IDs without spaces. Text flags combine Pango alignment (0, 1, 2), monospace (4) semibold (8) and two-line wrapping (16). Call `lines()` after a text draw to measure the number of lines used. `outline` draws a dashed rectangle.

Use `assets(font, icons)` for an executable-relative font file and icon search path. `layer(id, placement, width, outside)` opens an overlay on the main window. Supported placements are `center`, `top`, `anchor` beside a canvas hit, `@id` below a widget and `>id` next to its upper edge. The last argument is the action for a click outside. `close(id)` removes the layer. Use `clear(id)` to empty a row or column.

Call `listen(id, action)` for entry or dropdown changes. `set` suppresses that listener for programmatic changes. `focus("")` clears main window focus. `cycle("first second third")` gives the Tab order and skips hidden or disabled controls. Pass an empty string to restore normal navigation. Main window shortcuts emit `key NAME` separately from button actions. Use `capture(true)` to collect the next shortcut as `capture NAME`. The `suggest` entry sends `result+` and `result-` for Down and Up, and `option` buttons truncate long labels.

Use `zone` with role 1 for selectable base cells, 2 for top resize handles and 3 for bottom handles. A `pages` canvas with `track(id, step)` uses a frame clock to scroll between rows. Draw one extra row above and below, and move the logical first row on `wheel+` and `wheel-`. For long documents in a native scroller call `band(id, scroller, margin)` before `begin`. It returns the first pixel to paint. Paint through that origin plus the viewport height and twice the margin, keeping the document height and hit coordinates absolute. The bridge requests another paint as the viewport approaches either edge.

This is a focused binding with a single application, one interactive child at a time, and a single event queue. Linux worker helpers launch the current executable via `/proc/self/exe`. It does not implement a complete GTK binding or accessibility nodes for individual painted canvas items.
