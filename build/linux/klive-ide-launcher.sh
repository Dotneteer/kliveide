#!/bin/sh
# The Linux launcher of Klive IDE (issue #1146). `build/after-pack.cjs` renames Electron's binary to
# `klive-ide.bin` and puts this script in its place, so the AppImage's AppRun, a desktop entry and
# the `klive` command line (resources/cli/klive) all start here.
#
# Chromium's sandbox needs unprivileged user namespaces. Ubuntu 23.10+ (and distributions built on
# it, such as Linux Mint 22) restrict them through AppArmor for applications without a profile, and
# Chromium then falls back to its setuid `chrome-sandbox` helper. Inside an AppImage that helper is
# never owned by root, so Chromium aborts with "The SUID sandbox helper binary was found, but is
# not configured correctly". On such a system this launcher adds `--no-sandbox`; everywhere else the
# sandbox stays on. Klive's windows run with Node integration, so their renderers are not sandboxed
# in any case.
#
# KLIVE_LAUNCHER_PROC and KLIVE_LAUNCHER_UNSHARE are test hooks (test/scripts/linux-launcher.test.ts):
# the /proc folder to read and the `unshare` command to try.

# --- Follow symlinks to the real launcher, which sits beside the binary
SELF="$0"
while [ -L "$SELF" ]; do
  LINK=$(readlink "$SELF")
  case "$LINK" in
    /*) SELF="$LINK" ;;
    *) SELF="$(dirname "$SELF")/$LINK" ;;
  esac
done
HERE=$(cd "$(dirname "$SELF")" && pwd)
BIN="$HERE/klive-ide.bin"

# --- Node mode (the `klive` command line) has no sandbox and must get its arguments unchanged
if [ -n "$ELECTRON_RUN_AS_NODE" ]; then
  exec "$BIN" "$@"
fi

# --- Asked for already: nothing to add
for ARG in "$@"; do
  if [ "$ARG" = "--no-sandbox" ]; then
    exec "$BIN" "$@"
  fi
done

PROC="${KLIVE_LAUNCHER_PROC:-/proc}"
UNSHARE="${KLIVE_LAUNCHER_UNSHARE:-unshare}"

# --- Succeeds when Chromium's user-namespace sandbox cannot start here
sandbox_blocked() {
  # --- AppArmor's restriction (Ubuntu 23.10+): a namespace can still be created, but it gets no
  # --- capabilities, so `unshare` alone would not show it
  if [ "$(cat "$PROC/sys/kernel/apparmor_restrict_unprivileged_userns" 2>/dev/null)" = "1" ]; then
    return 0
  fi
  # --- Debian's older switch
  if [ "$(cat "$PROC/sys/kernel/unprivileged_userns_clone" 2>/dev/null)" = "0" ]; then
    return 0
  fi
  # --- Anything else that forbids them (user.max_user_namespaces = 0, a container's seccomp filter)
  if command -v "$UNSHARE" >/dev/null 2>&1 && ! "$UNSHARE" --user true >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

if sandbox_blocked; then
  exec "$BIN" --no-sandbox "$@"
fi
exec "$BIN" "$@"
