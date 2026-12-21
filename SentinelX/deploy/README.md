# Deploy SentinelX on one Linux VM

The deployment runs one FastAPI worker, one Kafka broker, Prometheus, Grafana and a Caddy HTTPS gateway. It uses the saved CPU inference model. Keep CUDA training on a separate GPU machine. This setup is intended for a single trusted analyst and a demonstration or pilot. Use fictional data for a public demonstration.

## Prepare the host once

Use an x86-64 Linux VM with Python 3.10+, Git, Bash, Docker Engine with the Compose plugin and a dedicated SSH user who can run Docker. Point a DNS hostname at the VM. Allow TCP 80 and 443 for Caddy and restrict SSH to trusted deployment access. The release script uses SSH port 22. The host must be able to reach its own HTTPS hostname.

Run the following as the deployment user. Replace `fraud.example.org` with your hostname. The public repository includes 45 fictional payments. For an authorized dataset, transfer the CSV privately to the host and use its path instead of `datasets/sample.csv`.

```bash
git clone https://github.com/prathmeshsapkal009-ai/College20511.git
cd College20511/SentinelX
python3 deploy/setup.py --domain fraud.example.org --dataset datasets/sample.csv
```

Setup refuses to overwrite an existing private directory. The owner-only directory `~/sentinelx/private/` stays outside releases and Git. Keep these files on the VM.

| File | Purpose |
| --- | --- |
| `dashboard.password` | Generated password for the browser login `analyst`. Store a copy in your password manager. |
| `users` | Password hash used by Caddy. |
| `settings/training.key` | Separate key for case decisions and authorized candidate training. |
| `settings/gemini.env` | Optional. Edit privately on the server to enable Gemini. Leave the key blank for local answers. |
| `Fraud_detection.csv` | Read-only input to the API. The build never consumes the dataset. |
| `deploy.env` | Hostname, port bindings and private directory location. |

## Enable deployment from GitHub

In the repository's **Settings → Secrets and variables → Actions**, add four repository secrets. Use a dedicated SSH key pair. Install its public key for the deployment user. Docker access grants extensive control over the VM, so restrict who can change the workflow and merge to `main`.

| Secret | Value |
| --- | --- |
| `SENTINELX_VM_HOST` | VM hostname or IPv4 address without a scheme |
| `SENTINELX_VM_USER` | SSH login name |
| `SENTINELX_SSH_KEY` | Multiline private deployment key for noninteractive SSH |
| `SENTINELX_KNOWN_HOSTS` | Verified OpenSSH known_hosts entry matching the VM host above. Confirm the host key against the VM console. |

Set repository **variable** `SENTINELX_DEPLOY_ENABLED` to `true` only after host setup. Select **Actions → SentinelX → Run workflow** on `main`. Later pushes affecting SentinelX run the same checks and deploy automatically while enabled. Pull requests only run verification. Without this variable the workflow builds and tests without contacting a VM.

The workflow builds the app, starts an isolated stack, tests HTTPS and access controls, submits a fictional event through Kafka, then recreates the app and checks that the pending training case survived. The release step transfers that same image over SSH and checks the server via its HTTPS address. It never sends test transactions to the VM.

## Use and maintain the deployment

Open `https://YOUR-HOST/`. Sign in as `analyst`. The dashboard links to `/grafana/d/sentinelx` and `/prometheus/alerts` through the same login. The internal Grafana viewer is reachable only via the gateway from outside Docker. For an API client, use HTTP Basic over HTTPS and include `X-Training-Key` on training routes. The Windows development server continues to use the Bearer token.

Run these read-only checks on the VM after activation.

```bash
cd ~/sentinelx
revision=$(cat current)
export SENTINEL_IMAGE="sentinelx-app:$revision"
docker compose -p sentinelx-prod --env-file private/deploy.env -f "releases/$revision/deploy/compose.yaml" ps
python3 "releases/$revision/deploy/verify.py"
```

If verification fails after an upgrade, the activation script attempts to restore the previous release. To restore a retained revision manually, use `bash ~/sentinelx/releases/<full-sha>/deploy/activate.sh <full-sha>` with its image still on the VM. This changes the running software only. Keep encrypted backups of the private directory and persistent data before upgrades. For a consistent SQLite copy, run the following from the same shell as the checks.

```bash
umask 077
docker compose -p sentinelx-prod --env-file private/deploy.env -f "releases/$revision/deploy/compose.yaml" exec -T app python -c \
  'import sqlite3; sqlite3.connect("/app/runtime/sentinelx.db").backup(sqlite3.connect("/tmp/cases.db"))'
docker compose -p sentinelx-prod --env-file private/deploy.env -f "releases/$revision/deploy/compose.yaml" cp app:/tmp/cases.db "private/cases-$(date +%Y%m%d-%H%M%S).db"
```

Keep the SQLite snapshot, original CSV and training key on authorized machines only. For offline training use the matching code and set `SENTINEL_DB` to the snapshot path. The operator key must match the training machine's private key file. Train and validate a candidate independently before changing the active model.

The `sentinelx-prod` Docker volumes hold SQLite, Kafka, Grafana, Prometheus, and TLS state. Avoid `down -v` on the VM. The broker and SQLite are single-node. There is no automatic failover, per-person identity management, or off-host backup service. Protect disks and backups, budget for brief downtime on releases, and review access controls before handling real payments.
