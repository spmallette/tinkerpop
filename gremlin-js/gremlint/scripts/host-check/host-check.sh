#!/bin/bash
#
#
# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
#

# Checks that gremlint's formatted output parses in each host language. In a node container it builds gremlint from a
# copy of the clone, formats the corpus of each host flavor with format-corpus.mjs and parses the javascript outputs
# with TypeScript; then it hands each other flavor's outputs to that host's own parser in its pinned image. Needs only
# Docker and writes nothing into the clone. Runs every step and exits non-zero if any of them failed. Run it from the
# clone root as gremlin-js/gremlint/scripts/host-check/host-check.sh, or as npm run host-check in gremlin-js/gremlint.
# Not run by Maven, npm test or CI.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${HERE}/../../../.." && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "${OUT}"' EXIT
# the checker images do not all run as root
chmod 755 "${OUT}"

FAILED=()

step() {
  local name="$1"
  shift
  echo "== ${name}"
  if ! "$@"; then
    FAILED+=("${name}")
  fi
}

step "format, javascript" docker run --rm -v "${ROOT}:/src:ro" -v "${OUT}:/out" node:24.15.0 bash -c '
  set -euo pipefail
  mkdir /work
  tar -C /src -cf - --exclude=node_modules --exclude=target --exclude=.duel-cache \
    --exclude=gremlin-js/node --exclude=gremlin-js/gremlin-javascript/node \
    --exclude=gremlin-js/gremlin-mcp/node --exclude=gremlin-js/gremlint/node \
    gremlin-js gremlin-language/src/main/antlr4 gremlin-test/src/main/resources | tar -C /work -xf -
  cd /work/gremlin-js
  npx -y npm@10.9.4 ci --no-audit --no-fund
  npx -y npm@10.9.4 run build -w gremlint
  node gremlint/scripts/host-check/format-corpus.mjs /out
  node gremlint/scripts/host-check/javascript/check.mjs /out/javascript.json'

step "python" docker run --rm -v "${OUT}:/out:ro" -v "${HERE}/python:/checker:ro" \
  python:3.12.16-slim python /checker/check.py /out/python.json

step "go" docker run --rm -v "${OUT}:/out:ro" -v "${HERE}/go:/checker:ro" -w /checker \
  golang:1.27.5 go run . /out/go.json

step "java" docker run --rm -v "${OUT}:/out:ro" -v "${HERE}/java:/checker:ro" \
  eclipse-temurin:17.0.21_9-jdk java /checker/Check.java /out/java.json

step "groovy" docker run --rm -v "${OUT}:/out:ro" -v "${HERE}/groovy:/checker:ro" \
  groovy:6.0.0-jdk17 groovy /checker/check.groovy /out/groovy.json

# dotnet run writes obj/ and bin/ into the project directory, so it runs on a writable copy of the checker
step "dotnet" docker run --rm -v "${OUT}:/out:ro" -v "${HERE}/dotnet:/checker:ro" \
  -e DOTNET_CLI_TELEMETRY_OPTOUT=1 -e DOTNET_NOLOGO=1 \
  mcr.microsoft.com/dotnet/sdk:10.0.405 bash -c 'cp -r /checker /work && dotnet run --project /work -- /out/dotnet.json'

if [ ${#FAILED[@]} -gt 0 ]; then
  echo "host-check failed: ${FAILED[*]}"
  exit 1
fi
echo "host-check passed"
