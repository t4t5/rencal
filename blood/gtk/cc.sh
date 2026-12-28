#!/usr/bin/env bash
set -eu
case " $* " in
    *" -c "*) option=--cflags ;;
    *) option=--libs-only-L ;;
esac
flags=$(pkg-config "$option" gtk4 fontconfig)
read -r -a args <<< "$flags"
exec "${BLOOD_GTK_CC:-clang}" "${args[@]}" "$@"
