# Windows x64 packages

Build on x86_64 Linux with the [development dependencies](../../../README.md#contributing), rustup with stable Rust, Git, Python 3, jq, curl, tar, xz, zip, unzip and ImageMagick 6 or 7. Run these commands at the repository root.

```sh
rustup target add --toolchain stable x86_64-pc-windows-gnullvm
just package-windows
```

The demo and release packages cross-compile the native NSH Windows runner, the renCal backend and the five providers from the caldir revision pinned in `flake.lock`. The providers run without a console or a separate Visual C++ runtime installation. The toolchain, caldir sources and builds are cached in `app/target/windows/`.

## Pull request checks

For app changes, `windows-build` builds a debug copy with sample calendars and skips the five sync providers. On Windows, `windows-app` launches that copy, waits for the Create Event button through UI Automation and checks that closing the window exits cleanly. The full installer checks run separately for packaging changes, manual builds and releases.

To reproduce the launch check, run `just build-windows-smoke` on Linux. Copy `app/target/windows/renCal-smoke.zip` to the repository root on Windows and run `.\scripts\test-windows-launch.ps1` there in Windows PowerShell 5.1.

## Installer

For an unsigned test installer, run **NSH Windows packages** in GitHub Actions and download `unsigned-windows-x86_64`. The workflow builds on Linux, then compiles the installer and tests installation, replacement and removal on Windows.

To build locally on Linux, install PowerShell 7, Wine and [Inno Setup 6](https://jrsoftware.org/inno-setup/downloads) in your Wine prefix. With Inno Setup in its default location, run this at the repository root. Adjust `ISCC_EXE` if you installed it elsewhere.

```sh
ISCC_EXE="${WINEPREFIX:-$HOME/.wine}/drive_c/Program Files (x86)/Inno Setup 6/ISCC.exe" just installer-windows
```

The installer is in `app/target/windows/bundle/windows/` and its matching update ZIP is in `app/target/windows/bundle/update/`. Run the setup executable to install for your Windows user. It creates a Start menu entry and offers a desktop shortcut. Launch renCal once to register calendar files and links. Choose **Quit renCal** in the system tray before uninstalling from **Settings → Apps → Installed apps**. Removing or replacing the app leaves calendars and preferences in place.

## Signing and publishing

Pushes to `main` with a new app version build Windows packages alongside Linux and macOS. Until signing is enabled, Windows builds stay in Actions. Pull requests and manual runs always produce unsigned test packages.

1. Set up a public trust profile in [Microsoft Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-signing-integrations). Give the [Artifact Signing Certificate Profile Signer role](https://learn.microsoft.com/en-us/azure/artifact-signing/tutorial-assign-roles) to the release identity on that profile.
2. Configure [GitHub OIDC for Azure](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-azure) for the `main` branch of `t4t5/rencal`. Restrict the federated subject to `repo:t4t5/rencal:ref:refs/heads/main`.
3. Set the repository Actions variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `WINDOWS_SIGNING_ENDPOINT`, `WINDOWS_SIGNING_ACCOUNT` and `WINDOWS_SIGNING_PROFILE`. Use the account's regional endpoint and the account and profile names. Set `WINDOWS_SIGNING_ENABLED` to `true` last.

The release job signs and timestamps renCal and the providers before making the ZIP and installer. Inno Setup signs the installer and uninstaller with the same profile. A signing or verification failure stops the release. The existing NSH update key signs the manifest that points to the Windows ZIP. The uninstaller and the Installed apps entry use NSH's expected layout so in-app updates can preserve them.

## Release ZIP

`just package-windows` produces `app/target/windows/renCal-<version>-windows-x86_64.zip`. It extracts the ZIP to check the executable, app metadata, assets and five bundled providers. This is an unsigned build.

Extract the whole `renCal` folder to a permanent, writable location on Windows, such as `%LOCALAPPDATA%\Programs\renCal`. Open **`renCal.exe`** directly. The app registers the `rencal://` protocol and appears under **Open with** for `.ics` files. Leave the folder in place so Windows can find the executable.

This build uses your calendars. Settings live under `%APPDATA%\rencal` and `%APPDATA%\caldir`. Calendars default to `%USERPROFILE%\caldir`. Closing the window keeps renCal running for reminders. Click its system tray icon to reopen it or right-click and choose **Quit renCal** before replacing the folder with a newer build.

## Isolated demo

Run `just build-windows-demo` at the repository root and copy `app/target/windows/renCal-demo.zip` to Windows.

Extract the ZIP to a writable folder and open **`renCal\Demo.cmd`**. The launcher points this debug build at the included sample calendars, sets the working directory and puts the bundled providers on the process's search path. Opening `bin\renCal.exe` directly skips that isolation and can load your own calendars. Keep real accounts off the demo.

To check persistence, press **C**, type an event title and press **Enter**. Close renCal, open `Demo.cmd` again and search for the title with **Ctrl+F**. Edits persist in the extracted `sample` folder. Extract a fresh copy to start over.
