{ pkgs ? import <nixpkgs> { }
, caldir ? builtins.getEnv "CALDIR_BLOOD"
}:
let
  root = if caldir == "" then "/home/t4t5/.worktrees/caldir/blood" else caldir;
  base = import (root + "/blood/shell.nix") { inherit pkgs; };
in base.overrideAttrs (old: {
  nativeBuildInputs = old.nativeBuildInputs ++ (with pkgs; [
    pkg-config gtk4 librsvg xvfb-run xdotool imagemagick adwaita-icon-theme
  ]);
})
