# Linux packages

Run `just nsh-package-linux` at the repository root on x86_64 or aarch64 Linux. It uses the NSH CLI matching `app/nsh.json`, Rust, GTK 4.14+ development files, jq, curl, binutils, bsdtar and desktop-file-utils. It caches checksum-verified copies of nFPM, appimagetool and the AppImage runtime under `app/target/linux/tools`.

For distribution, use the **NSH Linux packages** GitHub Actions workflow. It builds on Ubuntu 24.04 for both architectures and uploads test artifacts without publishing a release. A binary built on a newer distribution can require a newer glibc. The AppImage also needs GTK 4.14+ and `notify-send` on the host.

Use the four outputs under `app/target/linux/bundle/`. The intermediate files in `app/target/linux/nsh/` lack the CLI and providers.

- `deb/` and `rpm/` keep the package name `ren-cal`, desktop entry `renCal.desktop` and systemd user service `rencal-notifierd.service`. The AUR package `rencal-bin` uses the deb. Existing system installs update through their package manager.
- `appimage/` runs reminders while the app is open. Make the AppImage executable after downloading a workflow artifact.
- `update/` contains the complete portable installation for `scripts/write-update-manifests.sh`. In-app replacement needs a writable install directory. Only use the archive for the matching version in `app/nsh.json`.

## Arch upgrade test

After packaging, run the following from the repository root on an Arch machine with makepkg, fakeroot, Xvfb, xauth and dbus-run-session. Substitute the path to a cached Tauri package for your architecture.

```sh
just nsh-test-upgrade ~/.cache/yay/rencal-bin/rencal-bin-0.10.1-1-x86_64.pkg.tar.zst
```

The test creates a local package using the AUR template and increments its revision only when testing the same version. It installs both packages in sequence into a temporary pacman root and launches the upgraded app in a private session. Look for the final “Upgraded rencal-bin” message. The test uses host libraries and checks that the service is installed. It does not start a real systemd user service.
