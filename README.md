# renCal

<p align="center">
  <img src="website/public/app-icon.png" alt="renCal" width="100" />
</p>

<p align="center">
  <a href="https://rencal.org">rencal.org</a> · <a href="#install">install</a> · <a href="https://rencal.org/docs/installation/">docs</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-666666?labelColor=333333" alt="MIT license" /></a>
  <a href="https://github.com/t4t5/rencal/releases/latest"><img src="https://img.shields.io/github/v/release/t4t5/rencal?label=release&labelColor=333333&color=666666" alt="latest release" /></a>
  <a href="https://aur.archlinux.org/packages/rencal-bin"><img src="https://img.shields.io/aur/version/rencal-bin?label=aur&labelColor=333333&color=666666" alt="AUR version" /></a>
</p>

---

https://github.com/user-attachments/assets/cb64fe4e-c546-4f7b-b1c3-51692850847f

<p align="center">
  <b>Modern, open-source calendar app. Built for Omarchy.</b><br>
  Syncs with Google, iCloud, Outlook, and CalDAV using <a href="https://caldir.org">Caldir</a>.
</p>

## Features

- **Local-first** — Your events are stored as plaintext `.ics` files. Human-readable and agent-friendly.
- **Connect any provider** — Works with your existing Google, iCloud, Outlook or CalDAV account.
- **Natural-language input** — e.g. "lunch with Sarah tomorrow at 1pm".
- **Keyboard-driven** — Vim motions (`hjkl`) for navigation. See all shortcuts with <kbd>?</kbd>.
- **Themes** — Tokyo Night, Catppuccin Latte... It syncs with your Omarchy theme!

## Install

### Omarchy / Arch Linux (AUR)

```bash
yay -S rencal-bin
```

### Linux (deb/rpm/AppImage)

Download from the [Download page](https://rencal.org/download/).

### macOS

Needs macOS 14 Sonoma or later on Apple silicon.

```bash
brew install --cask rencal
```

Or download the latest `.dmg` from the [Download page](https://rencal.org/download/), open it, and drag renCal to `/Applications`.

### NixOS

```bash
nix profile install github:t4t5/rencal/v0.x.y
```

## Docs

See the [renCal documentation](https://rencal.org/docs/installation/).

## Screenshots

| Month view                                                                                     | Week view                                                                                     |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ![Month view](https://github.com/user-attachments/assets/72b2ba23-5503-4558-b018-0cb4ab97d0c9) | ![Week view](https://github.com/user-attachments/assets/9c209e19-53fd-440a-8278-13ca3ba13fc8) |

| Theme: Gruvbox                                                                              | Theme: Catppuccin Light                                                                              | Theme: Hackerman                                                                              |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ![Gruvbox](https://github.com/user-attachments/assets/f1e4560c-1680-4800-90e2-b68f001bd5ed) | ![Catppuccin Light](https://github.com/user-attachments/assets/6e25d158-10d1-46f9-9355-2bc5ec20d398) | ![Hackerman](https://github.com/user-attachments/assets/cdda52df-8e8c-46c8-b601-6eef66abce2b) |

| Connect account                                                                                     | Theme selector                                                                                     |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ![Connect account](https://github.com/user-attachments/assets/24899b23-d64f-4395-96e7-ca4acc14a4e9) | ![Theme selector](https://github.com/user-attachments/assets/86f0460f-6e71-48f4-b78a-8cfad3b602ab) |

## Development

Install Rust, Node.js (see `.node-version`), pnpm, Python 3, [just](https://just.systems/) and the [NSH CLI](https://github.com/longbridge/nsh/releases) pinned in `app/nsh-tools.json`. On Linux, install the GTK 4.14+ development files. Run these commands from the repository root.

```bash
just install
just demo
```

The demo generates mock calendars. Use `just dev` to open your own calendars. Both commands download and verify the pinned Caldir providers on first use, then reuse `app/native/providers/`.

| Command              | Purpose                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `just check`         | Check Rust, native bindings, TypeScript, lint and unused exports                                                  |
| `just test-rust`     | Run backend unit tests against a private calendar without the headless app runner                                 |
| `just test-ts`       | Run the headless TS suite against a private calendar without running Rust tests                                   |
| `just test`          | Run the Rust and headless TS suites against a private calendar                                                    |
| `just test-native`   | Run `*.native.test.tsx` on AppKit or GTK against a private calendar                                               |
| `just test 'flow:'`  | Run only the event editing flows                                                                                  |
| `just build`         | Compile the app bundle into `app/.nsh/out/`                                                                       |
| `just package-linux` | Build and verify the [Linux packages](app/packaging/linux/README.md)                                              |
| `just package-macos` | Sign and notarize the macOS app, DMG and update archive using [Apple credentials](app/packaging/macos/package.sh) |
| `just test-sdk`      | Pack and test the [view SDK](packages/sdk/README.md)                                                              |

Use `just test`, `just test-ts` or `just test-rust` for app tests. Running `nsh test` directly can write to your real calendars. Filter backend tests with `just test-rust control::`. For CLI or sibling crate tests, pass the target after the filter, as in `just test-rust no_arguments rencal` or `just test-rust theme rencal-config`. To test all Rust crates together as CI does, run `just test-rust "" workspace`.

In linked worktrees outside CI, checks and tests default to two Cargo build jobs, two Rust test threads and two NSH test workers. Set `CARGO_BUILD_JOBS` for builds or `RENCAL_TEST_JOBS` for tests. Rust also respects `RUST_TEST_THREADS`.

## Releases

The release workflow reads the app version from `app/nsh.json`. A push to `main` with a new version runs checks, builds Linux packages for x86_64 and aarch64 and notarizes the Apple silicon app. It signs the NSH update manifest with `NSH_UPDATE_KEY` and the macOS update archive with the legacy Tauri signing key for existing installations. The AUR job runs after publication.
