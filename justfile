# List all available tasks
default:
    @just --list

# Install NPM dependencies
install:
    pnpm install

# Run with your calendars and hot reload
[working-directory('app')]
dev: providers
    RENCAL_ANNOTATE=1 nsh run .

# Run with a generated calendar for this week
demo: providers
    scripts/nsh-sandbox.sh run

# Cross-build the Windows x64 demo from x86_64 Linux
build-windows-demo:
    bash app/packaging/windows/package.sh --demo

# Build the Windows launch test with sample calendars and no sync providers
build-windows-smoke:
    bash app/packaging/windows/package.sh --smoke

# Build the app bundle without packaging or signing
[working-directory('app')]
build: providers
    nsh build --release

# Check native modules, generated TypeScript declarations and app code
check:
    #!/usr/bin/env bash
    set -euo pipefail
    source scripts/local-jobs.sh
    cargo clippy --workspace --locked --manifest-path app/native/Cargo.toml -- -D warnings
    pnpm typecheck
    pnpm lint
    pnpm find:unused-exports

# Run Rust and TS tests against an isolated calendar
test filter="":
    scripts/nsh-sandbox.sh test {{quote(filter)}}

# Run the headless TS suite against an isolated calendar
test-ts filter="":
    scripts/nsh-sandbox.sh test-ts {{quote(filter)}}

# Run *.native.test.tsx on this machine's real host (AppKit or GTK), with real input
test-native filter="":
    scripts/nsh-sandbox.sh test-native {{quote(filter)}}

# Test the backend, the rencal CLI, a sibling crate or the whole workspace
test-rust filter="" target="rencal-native":
    scripts/nsh-sandbox.sh test-rust {{quote(filter)}} {{quote(target)}}

format:
    cargo fmt --all --manifest-path app/native/Cargo.toml

# Run website docs (dev mode)
web:
    pnpm --dir website dev

# Preview README as GitHub renders it (dark by default; `just readme-preview light`)
readme-preview theme="dark":
    #!/usr/bin/env bash
    set -euo pipefail
    out=.readme-preview.html
    # Export next to the README so relative image paths keep working.
    uvx grip --export --quiet --user "$(gh api user --jq .login)" --pass "$(gh auth token)" README.md "$out"
    sed -i 's|<html lang="en">|<html lang="en" data-color-mode="{{ theme }}" data-{{ theme }}-theme="{{ theme }}">|' "$out"
    xdg-open "$out"

# Force deploy website (used to update /releases)
deploy-web:
    gh workflow run website.yml --ref main
    gh run watch

# Assemble the view SDK from the app's TypeScript sources
sdk:
    node scripts/build-sdk.mjs

# Check a standalone plugin against the packed SDK
test-sdk:
    bash scripts/test-sdk.sh

# Publish the SDK after testing the packed runtime
publish-sdk: test-sdk
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ -n "$(git status --porcelain -- packages/sdk app scripts/build-sdk.mjs)" ]]; then
      echo "Commit changes to the SDK or its source before publishing." >&2
      exit 1
    fi
    # Views built with this SDK need the renCal release in engines.rencal; publish only once it's out.
    cd packages/sdk
    min=$(node -p 'require("./package.json").engines.rencal.replace(/^>=/, "")')
    if ! git rev-parse -q --verify "refs/tags/v$min" >/dev/null; then
      echo "This SDK needs renCal $min, which isn't released yet (no tag v$min); release it first." >&2
      exit 1
    fi
    npm publish

# Seed local-only calendars with edge-case events, e.g. `just fixtures overlaps "next week"`
fixtures scenario="all" week="today":
    scripts/seed-fixtures.sh "{{ scenario }}" "{{ week }}"

# Regenerate the desktop icons from the SVGs in app/packaging/icons/
icons:
    scripts/generate-icons.sh

# Download the pinned providers unless already installed
providers:
    scripts/install-caldir-providers.sh

# Move caldir-core and the provider binaries to a caldir release, e.g. `just bump-caldir v0.14.1`.
bump-caldir tag:
    scripts/bump-caldir.sh {{quote(tag)}}

# Build the providers from a local caldir checkout instead of the pinned release. Delete app/native/providers/ to undo.
build-providers-local caldir_repo="../caldir":
    scripts/build-local-caldir-providers.sh {{quote(caldir_repo)}}

# ---- NOTIFICATIONS

# Create test event 2 min from now with 1m reminder, then run the app to see the notification
test-notification:
    #!/usr/bin/env bash
    if date -d '+2 minutes' +%H:%M &>/dev/null; then
      start_time=$(date -d '+2 minutes' +%H:%M)
    else
      start_time=$(date -v+2M +%H:%M)
    fi
    caldir new "Test notification" --start "today ${start_time}" --reminder 1m
    echo "Event created at ${start_time} with 1m reminder. Notification should fire in ~1 minute."

clear-notification-cache:
    rm -f ~/.cache/rencal/delivered-reminders.json ~/.cache/rencal/last-reminder-check

# Build the standalone reminder daemon (Linux)
build-notifierd:
    cargo build --release --manifest-path app/native/Cargo.toml -p rencal-notifierd

# Install the reminder daemon binary + systemd user unit, then enable + start it.
# Also drops the rencal icon at the XDG user path so daemon notifications get
# the app icon (deb/rpm/AUR installs put it at /usr/share/icons/... instead),
# unless something is already there: Omarchy links its themed icon to that path
# and never replaces a regular file.
# Idempotent — safe to re-run after rebuilds.
install-notifierd: build-notifierd
    install -Dm755 app/native/target/release/rencal-notifierd ~/.local/bin/rencal-notifierd
    install -d ~/.config/systemd/user
    sed 's|/usr/bin/rencal-notifierd|%h/.local/bin/rencal-notifierd|' \
      app/native/crates/notifierd/rencal-notifierd.service \
      > ~/.config/systemd/user/rencal-notifierd.service
    [ -e ~/.local/share/icons/hicolor/scalable/apps/rencal.svg ] || install -Dm644 app/packaging/icons/linux.svg ~/.local/share/icons/hicolor/scalable/apps/rencal.svg
    systemctl --user daemon-reload
    systemctl --user enable --now rencal-notifierd.service
    -systemctl --user restart rencal-notifierd.service
    @echo
    systemctl --user status rencal-notifierd.service --no-pager --lines=0

# Remove the reminder daemon and its systemd unit
uninstall-notifierd:
    -systemctl --user disable --now rencal-notifierd.service
    rm -f ~/.local/bin/rencal-notifierd
    rm -f ~/.config/systemd/user/rencal-notifierd.service
    [ -L ~/.local/share/icons/hicolor/scalable/apps/rencal.svg ] || rm -f ~/.local/share/icons/hicolor/scalable/apps/rencal.svg
    systemctl --user daemon-reload

# Tail the reminder daemon's logs
notifierd-logs:
    journalctl --user -u rencal-notifierd.service -f

# Build and verify the Linux deb, RPM, AppImage and NSH update archive
package-linux:
    app/packaging/linux/package.sh

# Build, sign and notarize the macOS app, DMG and update archive (SKIP_NOTARIZE=1 to only sign)
package-macos:
    app/packaging/macos/package.sh

# Cross-build and verify the Windows x64 release ZIP from x86_64 Linux
package-windows:
    bash app/packaging/windows/package.sh

# Build a per-user Windows installer with PowerShell 7 and Inno Setup under Wine
installer-windows: package-windows
    pwsh -NoProfile -File app/packaging/windows/installer.ps1

# Upgrade a cached Tauri rencal-bin package to the local NSH deb in a temporary pacman root
test-upgrade previous:
    app/packaging/linux/test-upgrade.sh {{quote(previous)}}
