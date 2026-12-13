#!/bin/bash
set -euo pipefail

browser=mcr.microsoft.com/playwright:v1.62.1-noble@sha256:dcc5531e97840b9b5e794f2814476b21571c5124a3fca2267d73041f56e7580e
node_image=node:24.21.0-bookworm@sha256:6dac556d980b7f0e5498d08f08cee0ca67798b4ad6c23964a9214920e67758d0

# Join every task even if an earlier one failed. A successful last wait must
# never hide a scanner, fixture or test failure.
pids=()
names=()
start_task() {
  names+=("$1")
  "$@" &
  pids+=("$!")
}
join_tasks() {
  local failed=0 i
  for i in "${!pids[@]}"; do
    if ! wait "${pids[i]}"; then
      echo "::error::Failed task ${names[i]}" >&2
      failed=1
    fi
  done
  return "$failed"
}

release_fixture() {
  docker run --rm --network=none -v "$PWD:/work:ro" "$node_image" bash /work/scripts/check-release-container.sh
}
prepare_scanners() {
  node scripts/security/install-tools.mjs
  docker pull -q "$(node -p "require('./scripts/security/tools.json').semgrep.image")"
}
test_archive() {
  pnpm package:vps
  node scripts/security/test-archive.mjs
}
case "$1" in
  verify)
    start_task pnpm verify
    start_task prepare_scanners
    start_task release_fixture
    if [[ "$GITHUB_EVENT_NAME" != push ]]; then start_task docker pull -q "$browser"; fi
    join_tasks
    ;;
  security)
    start_task pnpm security:tools
    start_task test_archive
    join_tasks
    ;;
  browser)
    mkdir -p test-artifacts/security
    # Keep the bridge for local ICE, but mount neither .git nor runner credentials.
    docker run --rm --shm-size=1g --user "$(id -u):$(id -g)" \
      -e HOME=/tmp -e XDG_CONFIG_HOME=/tmp/config -e XDG_CACHE_HOME=/tmp/cache \
      -v "$PWD/dist:/work/dist:ro" -v "$PWD/dist-server:/work/dist-server:ro" \
      -v "$PWD/node_modules:/work/node_modules:ro" -v "$PWD/package.json:/work/package.json:ro" \
      -v "$PWD/scripts/security/browser.mjs:/work/scripts/security/browser.mjs:ro" \
      -v "$PWD/test-artifacts/security:/work/test-artifacts/security" \
      -w /work "$browser" node scripts/security/browser.mjs
    ;;
  *) exit 2 ;;
esac
