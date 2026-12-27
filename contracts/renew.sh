#!/usr/bin/env bash
# Renew the on-chain code for about 120 days so no user has to pay for it.
# Safe to run by anyone, any time.
set -euo pipefail
cd "$(dirname "$0")"

LEDGERS=2073600
SOURCE="${SOURCE:-runout-deployer}"
WASM=target/wasm32v1-none/release
for name in runout_registry runout_vault; do
  stellar contract extend --wasm "$WASM/$name.wasm" --ledgers-to-extend "$LEDGERS" \
    --durability persistent --source "$SOURCE" --network testnet
done
