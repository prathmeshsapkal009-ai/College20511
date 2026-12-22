#!/usr/bin/env bash
# Run on the VM. Releases are immutable Git revisions under ~/sentinelx/releases.
set -euo pipefail
root="$HOME/sentinelx"
revision=${1:?Pass the full Git commit SHA}
[[ "$revision" =~ ^[0-9a-f]{40}$ ]] || exit 2
exec 9>"$root/activate.lock"
flock -n 9 || { echo 'Another activation is in progress.' >&2; exit 1; }
cd "$root"
test -s private/deploy.env
test -s private/users
test -s private/settings/training.key
test -s private/Fraud_detection.csv

activate() {
    local id=$1
    local dir="$root/releases/$id/deploy"
    local compose=(docker compose -p sentinelx-prod --env-file "$root/private/deploy.env" -f "$dir/compose.yaml")
    export SENTINEL_IMAGE="sentinelx-app:$id"
    docker image inspect "$SENTINEL_IMAGE" >/dev/null || return 1
    if [[ -f "$dir/database.py" ]]; then
        python3 "$dir/database.py" --private-dir "$root/private" || return 1
    fi
    "${compose[@]}" config --quiet || return 1
    "${compose[@]}" run --rm -T --no-deps gateway caddy validate --config /etc/caddy/Caddyfile || return 1
    "${compose[@]}" up -d --wait database || return 1
    "${compose[@]}" exec -T database psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -c "ALTER TABLE sentinelx.payments ADD COLUMN IF NOT EXISTS signals text" || return 1
    "${compose[@]}" up -d --wait --wait-timeout 360 || return 1
    # Certificate issuance and the first Prometheus scrape can lag container startup.
    for try in {1..24}; do
        if python3 "$dir/verify.py" --private-dir "$root/private" 2>"$root/verify-error.log"; then
            return 0
        fi
        sleep 5
    done
    cat "$root/verify-error.log" >&2
    return 1
}

if activate "$revision"; then
    printf '%s\n' "$revision" >current.tmp
    mv -f current.tmp current
    echo "Verified release $revision"
else
    echo 'Release failed verification.' >&2
    if [[ -s current ]]; then
        previous=$(<current)
        if [[ "$previous" =~ ^[0-9a-f]{40}$ && "$previous" != "$revision" ]]; then
            echo "Restoring $previous"
            activate "$previous" || echo 'Rollback failed. Check the host.' >&2
        fi
    fi
    exit 1
fi
