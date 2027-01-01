# Windows x64 demo

Build on x86_64 Linux with the [development dependencies](../../../README.md#contributing), rustup with stable Rust, Python 3, jq, curl, tar, xz, zip, unzip and ImageMagick 7. Run these commands at the repository root.

```sh
rustup target add --toolchain stable x86_64-pc-windows-gnullvm
just build-windows-demo
```

The recipe cross-compiles the native NSH Windows runner and the renCal backend. It caches LLVM-MinGW and the Windows caldir providers under `app/target/windows/` after checking their downloads. Copy only `app/target/windows/renCal-demo.zip` to Windows.

Extract the ZIP to a writable folder and open **`renCal\Demo.cmd`**. The launcher points this debug build at the included sample calendars, sets the working directory and puts the bundled providers on the process's search path. Opening `bin\renCal.exe` directly skips that isolation and can load your own calendars. Keep real accounts off the demo.

To check persistence, press **C**, type an event title and press **Enter**. Close renCal, open `Demo.cmd` again and search for the title with **Ctrl+F**. Edits persist in the extracted `sample` folder. Extract a fresh copy to start over.
