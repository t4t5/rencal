# Plugin internals

The [plugin guide](https://rencal.org/docs/plugins/create/) covers manifests and publishing. The app and directory indexer share the [manifest validator](../../crates/plugin-contract/src/lib.rs).

## Installation and recovery

Adding a repository to `plugins.toml` authorizes installation without the directory’s review screen. The [installer](installer/mod.rs) pins a commit, verifies release assets against GitHub’s SHA-256 digests and stages the package before replacing it. It records the commit, tag and digests in `plugins.lock` so restores use the same files.

[Reconciliation](installer/reconcile.rs) runs at startup and when declarations change. Removing an entry prunes only packages managed by the lock. A missing `plugins.toml` leaves installed packages alone.

A local checkout overrides a repository with the same plugin ID. Removing the checkout’s path restores the locked revision if the repository is still declared. Paths must be absolute or start with `~/` because `plugins.toml` itself may be a symlink.

## Providers

[Discovery](../state/providers.rs) prefers bundled binaries, then plugins, then `PATH`. A local checkout can link its build to `bin/caldir-provider-<slug>` or supply just the name and icon for a binary on `PATH`.

Providers run with the user’s permissions. Other Caldir clients need their own copy on `PATH`. Uninstalling a plugin leaves accounts, sessions and calendar data intact.

## Views

Each bundle runs in a [separate NSH engine](view_host.rs). The [SDK](../../../../packages/sdk/README.md) and app communicate through the [view protocol](../../../sdk/protocol.ts). Preserve `<plugin-id>/<view-id>` for saved settings and key bindings.

If Tauri installed a dual release without its NSH bundle, the [resolver](installer/resolve.rs) checks the pinned commit first. It can recover the bundle from the original release only if its tag still points to that commit.

`just test-sdk` builds the README example against the packed SDK. Run `just publish-sdk` only after releasing the minimum renCal version in `engines.rencal`.

## Previews

The [indexer](../../crates/plugin-indexer/src/preview.rs) reads `preview.png` from the default branch (up to 10 MiB and 20 megapixels), strips metadata and limits the longest edge to 960 pixels. Invalid previews leave the listing intact. Installed packages omit previews.
