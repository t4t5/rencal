# Linux packages

Run `just package-linux` at the repository root on x86_64 or aarch64 Linux. It uses the NSH CLI matching `app/nsh.json`, Rust, GTK 4.14+ development files, jq, curl, binutils, bsdtar and desktop-file-utils. It caches checksum-verified copies of nFPM, appimagetool and the AppImage runtime under `app/target/linux/tools`.

For distribution, use the **NSH Linux packages** GitHub Actions workflow. It builds on Ubuntu 24.04 for both architectures and uploads test artifacts without publishing a release. A binary built on a newer distribution can require a newer glibc. The AppImage also needs GTK 4.14+ and `notify-send` on the host.

Use the four outputs under `app/target/linux/bundle/`. The intermediate files in `app/target/linux/nsh/` lack the CLI and providers.

- `deb/` and `rpm/` keep the package name `ren-cal`, desktop entry `renCal.desktop` and systemd user service `rencal-notifierd.service`. The AUR package `rencal-bin` uses the deb. Existing system installs update through their package manager.
- `appimage/` runs reminders while the app is open. Make the AppImage executable after downloading a workflow artifact.
- `update/` contains the complete portable installation for `scripts/write-update-manifests.sh`. In-app replacement needs a writable install directory. Only use the archive for the matching version in `app/nsh.json`.

## Arch upgrade test

After packaging, run the following from the repository root on an Arch machine with makepkg, fakeroot, Xvfb, xauth, dbus-run-session and WebKitGTK 4.1 for the old app. Use a cached Tauri 0.10.1 package for your architecture.

```sh
just test-upgrade ~/.cache/yay/rencal-bin/rencal-bin-0.10.1-1-x86_64.pkg.tar.zst
```

The test creates a local package using the AUR template and increments its revision only when testing the same version. It starts Tauri in a private session, upgrades the package in a temporary pacman root and checks that launching NSH makes Tauri exit. It then exercises the new app through the CLI and verifies the saved preferences. Look for the final “Upgraded rencal-bin” message. The test uses host libraries and checks that the service is installed. It does not start a real systemd user service.

## Nix

The flake builds the app from source and shares `packaging/linux/install.sh` with the other Linux packages. The CLI version and release checksums live in `app/nsh-tools.json`. When upgrading NSH, update that file with the Rust crates and the CLI range in `app/nsh.json`.

NSH generates a separate Cargo workspace for the release runner. After changing NSH or Rust dependencies, run `just package-linux` and then `python3 scripts/nix-runner-deps.py` (Python 3.11+) to record the additional crates Nix needs offline. Review `app/packaging/linux/runner-deps.json` with the native lockfile.

After changing pnpm dependencies, run `nix build .#rencal.pnpmDeps --no-link`. If the hash changes, update the hash in `flake.nix` with the value reported by Nix. Verify the package with `nix build .#rencal`.
