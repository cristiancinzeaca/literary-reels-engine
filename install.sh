#!/usr/bin/env bash
#
# Leaves this folder ready to film. No root, no apt, nothing written outside the folder.
#
#   ./install.sh              everything, and a 12-second film as proof
#   ./install.sh --no-smoke   without the proof
#   ./install.sh --no-voice   without the Spanish voices (170 MB less)
#
# It can be run again at any time: what is already in place is kept.
set -euo pipefail
cd "$(dirname "$0")"
HERE="$PWD"
NODE_VERSION="22.21.1"
NPM_VERSION="10.9.4"

SMOKE=1
SETUP=()
for a in "$@"; do
  case "$a" in
    --no-smoke) SMOKE=0 ;;
    --no-voice) SETUP+=(--skip-voice) ;;
    -h|--help) sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $a (try --help)" >&2; exit 1 ;;
  esac
done

say() { printf '\n== %s\n' "$*"; }
stop() { printf '\nerror: %s\n' "$1" >&2; [ $# -gt 1 ] && printf '  -> %s\n' "$2" >&2; exit 1; }

# caches and temporary files stay here: in some machines /tmp is small and HOME is read-only
mkdir -p .cache/tmp .cache/npm .cache/node/bin 2>/dev/null && (: > .cache/tmp/write-test) 2>/dev/null \
  || stop "this folder is read-only" "copy the project to a folder of yours, for example /workspace/shared/literary-reels-engine"
export TMPDIR="$HERE/.cache/tmp" npm_config_cache="$HERE/.cache/npm" npm_config_update_notifier=false
# the voice engine must not look for graphics-card libraries that nobody here will use
export ONNXRUNTIME_NODE_INSTALL=skip ONNXRUNTIME_NODE_INSTALL_CUDA=skip
export PATH="$HERE/.cache/node/bin:$PATH"

fetch() { # url file
  if command -v curl >/dev/null 2>&1; then curl -fsSL --retry 3 --connect-timeout 20 -o "$2" "$1"
  elif command -v wget >/dev/null 2>&1; then wget -q -T 30 -O "$2" "$1"
  else python3 -I -c 'import sys,urllib.request;urllib.request.urlretrieve(sys.argv[1],sys.argv[2])' "$1" "$2"; fi
}

node_ok() { command -v node >/dev/null 2>&1 && npm -v >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||(a===20&&b>=12)?0:1)' 2>/dev/null; }

say "Node.js"
if ! node_ok; then
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) P=linux-x64 ;;
    Linux-aarch64) P=linux-arm64 ;;
    Darwin-arm64) P=darwin-arm64 ;;
    Darwin-x86_64) P=darwin-x64 ;;
    *) stop "Node 20.12 or newer is needed, and there is no ready-made one for $(uname -sm)" "install it from https://nodejs.org" ;;
  esac
  echo "not found: bringing Node $NODE_VERSION into .cache/node"
  T="$TMPDIR/node.tgz"
  if fetch "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-$P.tar.gz" "$T" 2>/dev/null; then
    tar -xzf "$T" -C .cache/node --strip-components=1
  elif [ "${P%-*}" = linux ] && fetch "https://registry.npmjs.org/node-$P/-/node-$P-$NODE_VERSION.tgz" "$T"; then
    # nodejs.org is closed on some networks; the npm registry carries the same program
    echo "nodejs.org does not answer: taking it from the npm registry"
    tar -xzf "$T" -C .cache/node --strip-components=1
    chmod +x .cache/node/bin/node
    fetch "https://registry.npmjs.org/npm/-/npm-$NPM_VERSION.tgz" "$TMPDIR/npm.tgz"
    mkdir -p .cache/node/lib/node_modules/npm
    tar -xzf "$TMPDIR/npm.tgz" -C .cache/node/lib/node_modules/npm --strip-components=1
    # they look for Node beside themselves, so that the whole folder can be moved
    for n in npm npx; do printf '#!/bin/sh\nD=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec "$D/node" "$D/../lib/node_modules/npm/bin/%s-cli.js" "$@"\n' "$n" > ".cache/node/bin/$n"; chmod +x ".cache/node/bin/$n"; done
  else
    stop "Node could not be downloaded" "allow nodejs.org or registry.npmjs.org in the network settings, or install Node 22 by hand"
  fi
  : > "$T"; [ ! -e "$TMPDIR/npm.tgz" ] || : > "$TMPDIR/npm.tgz"   # give the space back
  node_ok || stop "the downloaded Node does not run on this machine" "install Node 22 by hand and run ./install.sh again"
fi
echo "node $(node -v), npm $(npm -v)"

say "Packages (exact versions of package-lock.json)"
npm ci --no-audit --no-fund --loglevel=error || stop "npm could not install the packages" "check that registry.npmjs.org can be reached; behind a proxy, set HTTPS_PROXY"

say "FFmpeg, browser and voices"
node bin/reels.mjs setup ${SETUP[@]+"${SETUP[@]}"} || stop "something that is needed is missing (see the lines marked FAIL)" "docs/TROUBLESHOOTING.md has the remedy for each one"

node -e 'require("fs").rmSync(process.argv[1], { recursive: true, force: true })' "$npm_config_cache"   # 250 MB that nobody will read again

if [ "$SMOKE" = 1 ]; then
  say "Proof: checks and one small film"
  node bin/reels.mjs smoke || stop "the proof did not pass" "docs/TROUBLESHOOTING.md"
fi

say "Ready"
echo "./reels render --input examples/minimal.json      a first film, in out/ready/"
echo "./reels --help                                    everything else. Agents: read AGENT.md"
