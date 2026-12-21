#!/usr/bin/env bash
# Ship the exact image that passed CI, with only the deployment and monitoring files.
set -euo pipefail
umask 077
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]]
[[ "$VM_USER" =~ ^[a-z_][a-z0-9_-]*$ && "$VM_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]
install -d -m 700 "$RUNNER_TEMP/ssh"
key="$RUNNER_TEMP/ssh/key"
hosts="$RUNNER_TEMP/ssh/known_hosts"
printf '%s\n' "$VM_SSH_KEY" >"$key"
printf '%s\n' "$VM_KNOWN_HOSTS" >"$hosts"
unset VM_SSH_KEY VM_KNOWN_HOSTS
remote=(ssh -i "$key" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes
        -o UserKnownHostsFile="$hosts" -o ConnectTimeout=15 "$VM_USER@$VM_HOST")
release="sentinelx/releases/$GITHUB_SHA"
"${remote[@]}" "test -s sentinelx/private/deploy.env && mkdir -p $release"
git archive "$GITHUB_SHA:SentinelX" deploy monitoring | "${remote[@]}" "tar -xf - -C $release"
docker save "sentinelx-app:$GITHUB_SHA" | gzip -1 | "${remote[@]}" 'docker load'
"${remote[@]}" "bash $release/deploy/activate.sh $GITHUB_SHA"
