# Deploy SentinelX on one Linux VM

The deployment runs one FastAPI worker, one Kafka broker, Supabase Postgres 17, Prometheus, Grafana and a Caddy HTTPS gateway. It uses the saved CPU inference model. Keep CUDA training on a separate GPU machine. This setup is intended for a single trusted analyst and a demonstration or pilot. Use fictional data for a public demonstration.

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
| `postgres.env` | Private credentials used to initialize the local Supabase database. |
| `database.url` | Restricted PostgreSQL connection for the API. Keep it out of the browser, Git and CI logs. |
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

If verification fails after an upgrade, the activation script attempts to restore the previous release. To restore a retained revision manually, use `bash ~/sentinelx/releases/<full-sha>/deploy/activate.sh <full-sha>` with its image still on the VM. This changes the running software only. Keep encrypted backups of the private directory and persistent data before upgrades. The old SQLite file is a snapshot from before the switch. Run PostgreSQL backups after the switch.

## Supabase Postgres storage

The deployed stack uses the official `supabase/postgres` image on a private Docker network. It publishes no database port. There is no dependency on a hosted project or public API key. The API uses one serialized database session under the scoring lock. Payments, explanations' input vectors, review notes, training decisions, the audit trail and outgoing events are stored in the `sentinelx` schema. Row-level security is enabled on all six tables. The server login has limited grants and cannot bypass row-level security, edit the audit trail or give anonymous clients access.

The first start creates the database roles and schema via `deploy/db/schema.sql` and `deploy/db/login.sql`. A previous deployment with `/app/runtime/sentinelx.db` is imported in a single transaction into empty tables. The import checks counts before committing and preserves record order. The SQLite file remains in the runtime volume. After migration the app reads and writes PostgreSQL only. For an existing private directory, `python3 deploy/database.py` creates the new credentials once. The Windows and VM launchers already include this step.

From the VM shell configured above, save a consistent database backup inside the private directory.

```bash
umask 077
docker compose -p sentinelx-prod --env-file private/deploy.env -f "releases/$revision/deploy/compose.yaml" exec -T database pg_dump -U postgres -d postgres -n sentinelx -Fc > "private/sentinelx-$(date +%Y%m%d-%H%M%S).dump"
```

For Windows, run the following from the project directory. Docker copies the binary file without PowerShell text conversion.

```powershell
docker exec sentinelx-local-database-1 pg_dump -U postgres -d postgres -n sentinelx -Fc -f /tmp/sentinelx.dump
docker cp sentinelx-local-database-1:/tmp/sentinelx.dump "$HOME\sentinelx\private\sentinelx-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
```

For offline training on a GPU machine, use a private PostgreSQL session reachable from the trainer. Set `SENTINEL_DATABASE_URL_FILE` to the path of its restricted connection file. Keep the original CSV and matching training key on the authorized machine. The approved-case trainer opens a read-only session and still requires the separate operator key. The database hostname `database` resolves inside Compose only. The Windows development server continues to support an explicit SQLite snapshot via `SENTINEL_DB` when no PostgreSQL URL is configured.

### Optional managed Supabase project

For the standalone API or trainer, apply `deploy/db/schema.sql` to a dedicated Supabase project after inspecting it. Enable login on `sentinelx_app` with a new private credential. Keep the schema outside the exposed Data API schemas. Use a [direct or session pooler PostgreSQL connection](https://supabase.com/docs/guides/database/connecting-to-postgres) in `SENTINEL_DATABASE_URL_FILE`, with `sslmode=verify-full` and the matching trusted CA. Do not use a transaction pooler because the app sets session options. Starting the API seeds the selected database with transaction history. Only point it at a project authorized to hold that data.

### Windows localhost certificate

The Windows launcher uses a dedicated DNS-only server certificate valid for one year. To renew, move the existing private `tls` directory to a secure backup location and run the launcher again. Remove only the old certificate by its recorded thumbprint in Current User ? Trusted Root Certification Authorities. The public VM uses automatic Caddy HTTPS independently. A first-time Windows trust prompt requires approval by the signed-in user.

The Docker volumes hold Postgres, Kafka, Grafana, Prometheus and TLS state. Avoid `down -v` on a deployment. The broker and Postgres are single-node. There is no automatic failover, per-person identity management or off-host backup service. Protect disks and backups, budget for brief downtime on releases, and review access controls before handling real payments.
