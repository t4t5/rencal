# Sourced by checks and the sandbox. Leave room for other worktrees on the
# same machine and respect explicit limits.
if [[ -f "${BASH_SOURCE[0]%/*}/../.git" && -z ${CI:-} ]]; then
  export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"
  export RENCAL_TEST_JOBS="${RENCAL_TEST_JOBS:-2}"
  export RUST_TEST_THREADS="${RUST_TEST_THREADS:-$RENCAL_TEST_JOBS}"
fi
