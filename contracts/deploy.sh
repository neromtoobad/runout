#!/usr/bin/env bash
# Build both contracts and deploy a new registry to Stellar testnet.
# Needs stellar-cli 30+. Usage: contracts/deploy.sh [wait_secs] [refund_secs]
set -euo pipefail
cd "$(dirname "$0")"

WAIT_SECS="${1:-180}"
REFUND_SECS="${2:-2592000}"
USDC_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
ENV_FILE=../.env
OUT=../deployments/testnet.json
WASM=target/wasm32v1-none/release
DEPLOYER=runout-deployer

[ -f "$ENV_FILE" ] || install -m 600 /dev/null "$ENV_FILE"
if ! stellar keys address "$DEPLOYER" >/dev/null 2>&1; then
  stellar keys generate "$DEPLOYER" --network testnet --fund
fi

# The verifier only signs messages. It never holds funds or sends transactions.
if ! grep -q '^VERIFIER_SECRET=.' "$ENV_FILE"; then
  node -e 'const {generateKeyPairSync}=require("crypto");
    const k=generateKeyPairSync("ed25519").privateKey.export({format:"jwk"});
    console.log("VERIFIER_SECRET="+Buffer.from(k.d,"base64url").toString("hex"))' >> "$ENV_FILE"
fi
VERIFIER=$(VERIFIER_SECRET=$(grep '^VERIFIER_SECRET=.' "$ENV_FILE" | tail -1 | cut -d= -f2) node -e '
  const c=require("crypto"), der=Buffer.concat([Buffer.from("302e020100300506032b657004220420","hex"),Buffer.from(process.env.VERIFIER_SECRET,"hex")]);
  const pub=c.createPublicKey(c.createPrivateKey({key:der,format:"der",type:"pkcs8"})).export({format:"jwk"}).x;
  console.log(Buffer.from(pub,"base64url").toString("hex"))')

stellar contract build --meta source_repo=github:neromtoobad/runout
VAULT_WASM=$(stellar contract upload --wasm "$WASM/runout_vault.wasm" --source "$DEPLOYER" --network testnet)
TOKEN=$(stellar contract id asset --asset "USDC:$USDC_ISSUER" --network testnet)
REGISTRY=$(stellar contract deploy --wasm "$WASM/runout_registry.wasm" --source "$DEPLOYER" --network testnet -- \
  --config "{\"token\":\"$TOKEN\",\"vault_wasm\":\"$VAULT_WASM\",\"verifier\":\"$VERIFIER\",\"wait_secs\":$WAIT_SECS,\"refund_secs\":$REFUND_SECS}")

cat > "$OUT" <<JSON
{
  "network": "testnet",
  "registry": "$REGISTRY",
  "token": "$TOKEN",
  "usdcIssuer": "$USDC_ISSUER",
  "vaultWasm": "$VAULT_WASM",
  "verifier": "$VERIFIER",
  "waitSecs": $WAIT_SECS,
  "refundSecs": $REFUND_SECS
}
JSON
./renew.sh
echo "Registry: $REGISTRY"
