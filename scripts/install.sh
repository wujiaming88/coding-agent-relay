#!/bin/sh
set -eu

REPOSITORY_URL="https://github.com/wujiaming88/coding-agent-relay"
REF="${AGENTRELAY_REF:-main}"
SOURCE_DIR="${AGENTRELAY_SOURCE_DIR:-}"
PREFIX="${AGENTRELAY_NPM_PREFIX:-}"
TMP_DIR=""

fail() {
  printf 'AgentRelay installer: %s\n' "$*" >&2
  exit 1
}

cleanup() {
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT HUP INT TERM

has() { command -v "$1" >/dev/null 2>&1; }

OS="${AGENTRELAY_TEST_UNAME:-$(uname -s 2>/dev/null || true)}"
case "$OS" in
  Darwin|Linux) ;;
  *) fail "unsupported operating system '$OS'; use macOS or Linux." ;;
esac

if [ "$(id -u)" = "0" ] && [ "${AGENTRELAY_TEST_ALLOW_ROOT:-0}" != "1" ]; then
  fail "do not run this installer as root. Use a user-owned npm prefix instead."
fi

has node || fail "Node.js 20 or newer is required."
has npm || fail "npm is required."
has tar || fail "tar is required."
NODE_MAJOR=$(node -p "Number(process.versions.node.split('.')[0])" 2>/dev/null) || fail "could not determine the Node.js version."
case "$NODE_MAJOR" in
  ''|*[!0-9]*) fail "could not determine the Node.js version." ;;
esac
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 20 or newer is required; found $(node --version 2>/dev/null || printf unknown)."

TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/agentrelay-install.XXXXXX") || fail "could not create a temporary directory."

if [ -n "$SOURCE_DIR" ]; then
  [ -f "$SOURCE_DIR/package.json" ] || fail "AGENTRELAY_SOURCE_DIR does not contain package.json: $SOURCE_DIR"
  [ -f "$SOURCE_DIR/package-lock.json" ] || fail "AGENTRELAY_SOURCE_DIR does not contain package-lock.json: $SOURCE_DIR"
  cp -R "$SOURCE_DIR/." "$TMP_DIR/source"
else
  ARCHIVE="$TMP_DIR/source.tar.gz"
  ARCHIVE_URL="$REPOSITORY_URL/archive/$REF.tar.gz"
  printf 'Downloading AgentRelay source ref %s from the official repository...\n' "$REF"
  if has curl; then
    curl -fL --proto '=https' --tlsv1.2 -o "$ARCHIVE" "$ARCHIVE_URL" || fail "source download failed."
  elif has wget; then
    wget -O "$ARCHIVE" "$ARCHIVE_URL" || fail "source download failed."
  else
    fail "curl or wget is required to download the official source archive."
  fi
  mkdir "$TMP_DIR/unpacked"
  tar -xzf "$ARCHIVE" -C "$TMP_DIR/unpacked" || fail "could not extract the source archive."
  SOURCE_DIR=$(find "$TMP_DIR/unpacked" -mindepth 1 -maxdepth 1 -type d | sed -n '1p')
  [ -n "$SOURCE_DIR" ] && [ -f "$SOURCE_DIR/package.json" ] || fail "downloaded archive does not contain the AgentRelay package."
  mv "$SOURCE_DIR" "$TMP_DIR/source"
fi

printf 'Building a local npm package...\n'
(
  cd "$TMP_DIR/source"
  npm ci --ignore-scripts
  npm run build
  npm pack --ignore-scripts --pack-destination "$TMP_DIR"
) || fail "build or package creation failed."

PACKAGE=$(find "$TMP_DIR" -maxdepth 1 -type f -name 'agentrelay-*.tgz' | sed -n '1p')
[ -n "$PACKAGE" ] || fail "npm did not produce an AgentRelay package."

if [ -z "$PREFIX" ]; then
  PREFIX=$(npm config get prefix 2>/dev/null) || fail "could not determine the npm prefix."
fi
[ -n "$PREFIX" ] && [ "$PREFIX" != "undefined" ] || fail "npm prefix is empty."

PREFIX_PARENT=$PREFIX
while [ ! -e "$PREFIX_PARENT" ]; do PREFIX_PARENT=$(dirname "$PREFIX_PARENT"); done
[ -w "$PREFIX_PARENT" ] || fail "npm prefix is not writable: $PREFIX. Set AGENTRELAY_NPM_PREFIX to a user-owned directory, for example \"$HOME/.local\"."
mkdir -p "$PREFIX"

printf 'Installing AgentRelay into %s...\n' "$PREFIX"
npm install --global --prefix "$PREFIX" "$PACKAGE" || fail "global installation failed."

RELAY="$PREFIX/bin/relay"
[ -x "$RELAY" ] || fail "installation completed but relay was not found at $RELAY."
VERSION=$($RELAY --version) || fail "installed relay failed its version check."
printf 'Installed AgentRelay %s.\n' "$VERSION"

printf 'Installing managed Skills for detected hosts...\n'
$RELAY skills install --target all || fail "relay was installed, but managed Skill installation reported a failure. Run '$RELAY skills install --target all' after fixing permissions."

case ":${PATH:-}:" in
  *":$PREFIX/bin:"*) ;;
  *) printf 'Add %s/bin to PATH to invoke relay directly.\n' "$PREFIX" ;;
esac

printf '\nAgentRelay installation is complete. No repository was activated.\n'
printf 'A human can enable a repository later with:\n  cd <git-repository> && relay start "<task>"\n'
