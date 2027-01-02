# External HTTPS access to MITQ Tasks

English · [Русский](SERVER.ru.md)

The client connects to `https://api.example.com`. Caddy accepts the TLS connection and forwards the request to the local address `127.0.0.1:8080`. Registration and login do not require a JWT. For other routes MITQ verifies the JWT signature, the expiry and the current user rights. The task server and Caddy run on the same machine. Port 8080 does not need to be opened to the internet.

[Client requests and API methods](README.md) · [Caddyfile](Caddyfile) · [Proxy rules](api.caddy) · [Linux service](mitq-backend.service)

## 1. Prepare the server

The example requires Linux with systemd, glibc, OpenSSL 3 (`libcrypto.so.3`) and [Caddy installed with a service](https://caddyserver.com/docs/install). The configuration was tested on Caddy 2.11.9. Point the domain's DNS A record to the server. Add an AAAA record only for working IPv6. Allow incoming TCP connections on 80 and 443 in the server firewall and at the provider. This is required for [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https).

Unpack `MITQ-Backend.zip` and open a terminal in its directory. For ARM64 replace `linux-amd64` with `linux-arm64`. On Debian or Ubuntu install `libsqlite3-0` for SQLite or `libpq5` for PostgreSQL.

**Updating a running service.** First stop it with `sudo systemctl stop mitq-backend`. Save a backup of the data and the file `/etc/mitq/backend.env`. If it already contains `MITQ_JWT_SECRET`, keep this key. For the old version with a shared `MITQ_API_TOKEN`, replace it with a new `MITQ_JWT_SECRET` obtained via `openssl rand -hex 32`. Set the target DBMS before the first launch. The file `/var/lib/mitq-backend/mitq-data.json` must be accessible to the service for the [one-time import](README.md). Do not run the old and new versions at the same time.

```sh
sudo install -m 0755 linux-amd64/MITQ-Backend /usr/local/bin/MITQ-Backend
sudo install -d -m 0700 /etc/mitq
sudo install -m 0644 mitq-backend.service /etc/systemd/system/mitq-backend.service
```

On a fresh installation only, create the file with the key. The command refuses to replace an existing file.

```sh
sudo sh -c 'set -eC; umask 077; key=$(openssl rand -hex 32); printf "MITQ_JWT_SECRET=%s\n" "$key" > /etc/mitq/backend.env'
```

### Choosing storage

**SQLite.** The service runs with `DynamicUser=yes` in the directory `/var/lib/mitq-backend`. By default the file `mitq-data.sqlite3` is created. For a backup, stop the process, copy the state directory with all accompanying files to a secure place and start the service again.

**PostgreSQL.** Prepare the database and role according to the [guide](README.md). Via `sudoedit /etc/mitq/backend.env` add the lines, substituting your parameters.

```ini
MITQ_DATABASE_URL=postgresql:
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=tasks
PGUSER=tasks_app
PGCONNECT_TIMEOUT=5
```

For a remote PostgreSQL specify the server DNS name, `PGSSLMODE=verify-full` and `PGSSLROOTCERT` with a trusted certificate file accessible to the service. TLS in Caddy protects the connections of HTTP clients to the API. The PostgreSQL connection is configured separately.

If login requires a password, create the file `/etc/mitq/pgpass` as root in the [libpq format](https://www.postgresql.org/docs/current/libpq-pgpass.html) with `0600` permissions. If [LoadCredential in systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#LoadCredential=ID:PATH) is supported, add the following lines via `sudo systemctl edit mitq-backend`. The service receives its own copy of the file accessible only to it.

```ini
[Service]
LoadCredential=pgpass:/etc/mitq/pgpass
Environment=PGPASSFILE=%d/pgpass
```

For backup use [pg_dump](https://www.postgresql.org/docs/current/backup-dump.html) or the standard mechanism of your PostgreSQL server. Include all three tables in the backup, including `mitq_meta`.

### Launch

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now mitq-backend
sudo systemctl status mitq-backend --no-pager
```

After the update, verify login and access to the previous tasks. Move the original JSON from the working directory to a secure archive. Switching between already populated SQL databases does not migrate data.

To create the administrator with the login `admin`, generate a password with `openssl rand -hex 24`, prepend `Admin-` and store the password in a password manager. Via `sudoedit /etc/mitq/backend.env` add the line `MITQ_ADMIN_PASSWORD=your_password`, substituting the obtained value. Run `sudo systemctl restart mitq-backend`. After a successful launch, remove the password line and restart the service once more. The variable is considered only when creating the administrator. Only old-format tasks without owners are assigned to the administrator.

Verify that access without a token is denied. Expect `401` and the header `WWW-Authenticate: Bearer`.

```sh
curl -i http://127.0.0.1:8080/health
```

## 2. Connect the domain

Replace `api.example.com` with your DNS name without protocol, port and path. On a dedicated server the commands below replace the standard Caddyfile after a backup is saved. If Caddy already serves other sites, add only the site block with `import api.caddy` to the current configuration and keep the other blocks.

```sh
domain=api.example.com
sudo install -m 0644 api.caddy /etc/caddy/api.caddy
sed "s/^.*MITQ_DOMAIN.*{/$domain {/" Caddyfile | sudo tee /etc/caddy/mitq.Caddyfile >/dev/null
sudo caddy validate --config /etc/caddy/mitq.Caddyfile --adapter caddyfile
```

After a successful check on a dedicated server, run

```sh
sudo cp -n /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-mitq
sudo install -m 0644 /etc/caddy/mitq.Caddyfile /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

In the template you can keep `{$MITQ_DOMAIN}` if the variable is set in the Caddy process environment. For a manual launch from the configuration folder, run `MITQ_DOMAIN=api.example.com caddy run --config Caddyfile --adapter caddyfile`. For a different internal port, set the same `MITQ_PORT` value for both services and restart them. The signing key is needed only by the MITQ process.

## 3. Verify access from another computer

Use HTTPS from the first request and keep certificate verification enabled. For PowerShell 7.2 or newer run the [registration and login example](README.md), replacing `$base` with `https://api.example.com`. For Bash with curl and jq the following test works. On a repeated run, skip the registration command. The password and token are passed via standard input.

```bash
base=https://api.example.com
curl -i "$base/health"
read -rsp 'Password for alice: ' password
printf '\n'
body=$(printf '%s' "$password" | jq -Rs '{login:"alice",password:.}')
unset password
printf '%s' "$body" | curl -fsS -H 'Content-Type: application/json' --data-binary @- "$base/auth/register"
token=$(printf '%s' "$body" | curl -fsS -H 'Content-Type: application/json' --data-binary @- "$base/auth/login" | jq -er .access_token)
unset body
printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- "$base/health"
printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- "$base/tasks"
unset token
```

Without a token `/health` must return 401. After login you receive `{"status":"ok"}` and the task list. The password must contain 15 to 128 printable ASCII characters and at least one English letter. The JWT is valid for 15 minutes. Do not put `MITQ_JWT_SECRET` in JavaScript, HTML or a desktop application. Registration is open, and load is processed sequentially. Before opening the service to a wide audience, rate-limit login requests and review the limits of the [example](README.md).

## 4. Key rotation and diagnostics

To terminate all sessions of one user, call `POST /auth/logout` with that user's JWT. To rotate the signing key, use `sudoedit /etc/mitq/backend.env`, replace only the `MITQ_JWT_SECRET` value with the result of `openssl rand -hex 32` and run `sudo systemctl restart mitq-backend`. All previously issued JWTs become invalid. Users will need to log in again.

| Symptom | What to check |
|---|---|
| 401 | Login and password, the Authorization header, JWT expiry, server clock, role or key change |
| 403 | Administrator rights or a foreign browser Origin. Cross-origin access is disabled |
| 409 | A taken login or the record limit |
| 413 | The 64 KiB request body limit |
| 429 | Wait for the next one-minute login and registration window |
| 502 | MITQ service status, database settings, availability of libcrypto.so.3 and the library of the chosen DBMS, the internal port and the `journalctl -u mitq-backend -n 50` log |
| No certificate | DNS, port availability and `journalctl -u caddy -n 50` |

## Local TLS check without a domain

Start the server according to the [local guide](README.md). In another terminal, from the directory with the configurations, run `caddy run --config Caddyfile.local --adapter caddyfile`. For the local Caddy, set the same `MITQ_PORT` if you changed the port. The address `https://localhost:8443` is available only on this computer. The [local config](Caddyfile.local) disables installing the root certificate into the system. For curl use `--cacert` with the file `pki/authorities/local/root.crt` from the [Caddy data directory](https://caddyserver.com/docs/conventions#data-directory).

On Linux with the standard file locations, check HTTPS from a terminal with a valid JWT in the `token` variable.

```sh
ca="${XDG_DATA_HOME:-$HOME/.local/share}/caddy/pki/authorities/local/root.crt"
printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- --cacert "$ca" https://localhost:8443/health
```

On Windows the certificate path usually starts with `%APPDATA%\Caddy`. For a public service use the main Caddyfile.
