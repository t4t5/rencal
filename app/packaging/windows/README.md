# Windows x64 packages

Build on x86_64 Linux with the [development dependencies](../../../README.md#contributing), rustup with stable Rust, Git, Python 3, jq, curl, tar, xz, zip, unzip and ImageMagick 7. Run these commands at the repository root.

```sh
rustup target add --toolchain stable x86_64-pc-windows-gnullvm
just package-windows
```

Both recipes cross-compile the native NSH Windows runner, the renCal backend and the five providers from the caldir revision pinned in `flake.lock`. The providers run without a console or a separate Visual C++ runtime installation. The toolchain, caldir sources and builds are cached in `app/target/windows/`.

## Release ZIP

`just package-windows` produces `app/target/windows/renCal-<version>-windows-x86_64.zip`. It extracts the ZIP to check the executable, app metadata, assets and five bundled providers. This is an unsigned build.

Extract the whole `renCal` folder to a permanent, writable location on Windows, such as `%LOCALAPPDATA%\Programs\renCal`. Open **`renCal.exe`** directly. The app registers the `rencal://` protocol and appears under **Open with** for `.ics` files. Leave the folder in place so Windows can find the executable.

This build uses your calendars. Settings live under `%APPDATA%\rencal` and `%APPDATA%\caldir`. Calendars default to `%USERPROFILE%\caldir`. Closing the window keeps renCal running for reminders. Click its system tray icon to reopen it or right-click and choose **Quit renCal** before replacing the folder with a newer build.

## Isolated demo

Run `just build-windows-demo` at the repository root and copy `app/target/windows/renCal-demo.zip` to Windows.

Extract the ZIP to a writable folder and open **`renCal\Demo.cmd`**. The launcher points this debug build at the included sample calendars, sets the working directory and puts the bundled providers on the process's search path. Opening `bin\renCal.exe` directly skips that isolation and can load your own calendars. Keep real accounts off the demo.

To check persistence, press **C**, type an event title and press **Enter**. Close renCal, open `Demo.cmd` again and search for the title with **Ctrl+F**. Edits persist in the extracted `sample` folder. Extract a fresh copy to start over.
