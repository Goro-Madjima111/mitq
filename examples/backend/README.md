# MITQ Native task API

English · [Русский](README.ru.md)

[main.mtq](main.mtq) is a backend example for a website or a desktop application. The `http` package accepts requests, `auth` verifies passwords and signs JWTs. Task access rules and role management are defined by the application code. [HTTPS deployment](SERVER.md) · [Proxy rules](api.caddy) · [systemd service](mitq-backend.service)

## Database and updates

The server uses a single SQL database for accounts and tasks. All HTTP routes and JSON responses stay the same. The database is selected at startup of the same executable.

| Mode | `MITQ_DATABASE_URL` value | What is required |
|---|---|---|
| Default SQLite | Variable absent | Write permission in the working directory. The file `mitq-data.sqlite3` is created automatically |
| SQLite at another path | `sqlite:C:\MITQ\data\tasks.sqlite3` or `sqlite:/var/lib/mitq-backend/tasks.sqlite3` | Create the directory in advance and restrict access to it |
| PostgreSQL | `postgresql:` | libpq variables `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and access to the database |
| PostgreSQL with a URL | `postgresql://tasks_app@localhost:5432/tasks?connect_timeout=5` | The database and role must exist |

SQLite on Windows uses `winsqlite3.dll`, on macOS the system SQLite, and on Linux `libsqlite3.so.0`. For PostgreSQL install the libpq client library of the same architecture as the executable. If it is not found automatically, specify the full path in `MITQ_LIBPQ`. On Linux `libpq.so.5` is used by default, on macOS `libpq.5.dylib`. If the specified database is unavailable, the server does not open the HTTP port.

For PostgreSQL use a dedicated database or schema. The application role must have access to it, the right to create tables and an index on first startup, and rights to work with data. Example for PowerShell before starting the server

```powershell
$env:MITQ_LIBPQ = 'C:\Program Files\PostgreSQL\17\bin\libpq.dll'
$env:MITQ_DATABASE_URL = 'postgresql:'
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5432'
$env:PGDATABASE = 'tasks'
$env:PGUSER = 'tasks_app'
$env:PGCONNECT_TIMEOUT = '5'
$env:PGPASSFILE = "$env:APPDATA\postgresql\pgpass.conf"
```

Substitute your local library path and database parameters. Store the password in the [PostgreSQL password file](https://www.postgresql.org/docs/current/libpq-pgpass.html), separately from source code and JWTs. For a remote PostgreSQL use `PGSSLMODE=verify-full` and `PGSSLROOTCERT` with a trusted certificate authority. [libpq parameters](https://www.postgresql.org/docs/current/libpq-envars.html).

### Migration from mitq-data.json

1. Stop the old server. Save a backup copy of `mitq-data.json` and the current `MITQ_JWT_SECRET` in a secure place. If `mitq-data.json.tmp` remains, decide which snapshot to restore before starting the new version.
2. Choose an empty target database. Place the verified `mitq-data.json` in the **working directory of the process**. Make sure the service can read it. If the file is absent, the first startup creates an empty database.
3. Start a single instance of the new version. For the version with accounts, keep the previous signing key. The server migrates logins, salted password hashes, roles, session versions, tasks, owners, statuses and the next task number. Valid JWTs with the same key remain valid until expiry or revocation.
4. Verify login, `GET /auth/me`, `GET /tasks` and the administrator user list. After verification move the original JSON from the working directory to a secure archive. The server leaves this file unchanged.

Tables and data are created in a single transaction during the first import. If the import fails, fix the source snapshot or settings and start the server again. After successful initialization the presence of a record in `mitq_meta` prevents a repeated import, even when all tasks are deleted. Do not delete it manually. When switching a running SQL server between SQLite and PostgreSQL, data is not copied automatically. Use different JWT keys for independent databases.

**Snapshots from before users existed.** If the snapshot contains only the next number and the task list, all tasks get the owner `admin`. Set `MITQ_ADMIN_PASSWORD` to create the first administrator. Until this account is activated, login under it is closed. To migrate from the shared client `MITQ_API_TOKEN`, generate a new `MITQ_JWT_SECRET`. The shared token cannot be used to sign JWTs.

## Local launch

The ready-made files in `MITQ-Backend.zip` work without MITQ installed. On Windows CNG is used, on macOS CommonCrypto, on Linux glibc and OpenSSL 3 (`libcrypto.so.3`) are required. Choose a working directory with write permission. The server listens only on `127.0.0.1`. The `MITQ_PORT` variable changes the default port 8080.

For a first test run in PowerShell 7.2 or newer from the repository root, run the commands below. When upgrading, skip key generation and use the existing key. In the unpacked archive the program path is `.\windows-amd64\MITQ-Backend.exe`.

```powershell
$env:MITQ_JWT_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$server = Start-Process -FilePath .\MITQ-Backend.exe -PassThru -NoNewWindow
```

For a new Linux or macOS server, run the commands in the directory of the unpacked archive. When migrating accounts, keep the existing key. If needed, specify `linux-arm64`, `darwin-amd64` or `darwin-arm64` instead of `linux-amd64`.

```sh
export MITQ_JWT_SECRET="$(openssl rand -hex 32)"
chmod +x linux-amd64/MITQ-Backend
./linux-amd64/MITQ-Backend
```

`MITQ_JWT_SECRET` is 32 random bytes as 64 hexadecimal characters. These commands create a temporary key for testing. On a server, keep a permanent separate key for each application. Replacing it terminates all sessions. The key must not be given to the client.

**First administrator.** If needed, before starting, set `$env:MITQ_ADMIN_PASSWORD = Read-Host 'Admin password' -MaskInput` in PowerShell or `read -rsp 'Admin password: ' MITQ_ADMIN_PASSWORD && export MITQ_ADMIN_PASSWORD` in Bash. If the `admin` account is absent, the server creates it and stores the hash. After the first successful launch, remove the variable from the environment and restart the process. In PowerShell use `Remove-Item Env:MITQ_ADMIN_PASSWORD`, in Bash `unset MITQ_ADMIN_PASSWORD`. Setting the variable again does not change the existing password. Without this setting registration is available, and the `admin` login stays reserved.

To run from source, install the packages with `mitq install http`, `mitq install auth` and `mitq install db`. With the key set, run `mitq examples/backend/main.mtq` from the repository or `mitq main.mtq` from the archive. To build, use `mitq build examples/backend/main.mtq -o Tasks`. You can stop the server in the foreground with Ctrl+C, in the PowerShell example with `Stop-Process -Id $server.Id`.

## Registration, login and the first task

A login contains 3 to 32 characters, starts with `a–z`, and may continue with `a–z`, digits and `_`. A password contains **15–128 printable ASCII characters** and at least one English letter `A–Z` or `a–z`. Digits, spaces and English keyboard punctuation are allowed. Case and spaces are significant. The rule is the same for users and the administrator. A task title can be in any language.

```powershell
$base = 'http://127.0.0.1:8080'
$json = 'application/json; charset=utf-8'
$body = @{login='alice'; password=(Read-Host 'Password' -MaskInput)} | ConvertTo-Json
Invoke-RestMethod "$base/auth/register" -Method Post -ContentType $json -Body $body
$session = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType $json -Body $body
Remove-Variable body
$headers = @{Authorization="Bearer $($session.access_token)"}
Invoke-RestMethod "$base/auth/me" -Headers $headers
$task = Invoke-RestMethod "$base/tasks" -Headers $headers -Method Post -ContentType $json -Body '{"title":"Check the API"}'
Invoke-RestMethod "$base/tasks" -Headers $headers
Invoke-RestMethod "$base/tasks/$($task.id)" -Headers $headers -Method Patch -ContentType $json -Body '{"done":true}'
Invoke-RestMethod "$base/auth/logout" -Headers $headers -Method Post -ContentType $json -Body '{}'
```

On a repeated login, skip the registration request. To contact a server, replace `$base` with its HTTPS address. To change a role, log in as `admin` and pass its JWT in `$headers`.

```powershell
Invoke-RestMethod "$base/admin/users" -Headers $headers
Invoke-RestMethod "$base/admin/users" -Headers $headers -Method Patch -ContentType $json -Body '{"login":"alice","role":"admin"}'
```

## Client requests

Only registration and login are available without a JWT. Send flat JSON and the `Content-Type: application/json` header. On login the server returns `access_token`, `token_type` with the value `Bearer`, `expires_in` in seconds and the `user` profile. For other operations send `Authorization: Bearer <access_token>`. The JWT is signed with HS256 and is valid for 900 seconds. When it expires you must log in again. After logout or a role change all tokens of that user stop working, including on other devices.

| Request | Data | Success |
|---|---|---|
| POST /auth/register | `login`, `password` | 201, profile with the role `user`. A role passed during registration is ignored |
| POST /auth/login | `login`, `password` | 200, JWT and profile |
| GET /auth/me | — | 200, current profile |
| POST /auth/logout | `{}` | 204, all sessions of the user are terminated |
| GET /admin/users | Administrator only | 200, logins and roles without hashes |
| PATCH /admin/users | `login` and `role`, administrator only | 200, changed profile. You cannot change your own role or the role of `admin` with the login `admin` |
| GET /health | — | 200, server status |
| GET /tasks | — | 200, available tasks |
| POST /tasks | `{"title":"Check the API"}` | 201, new task with the fields id, title, done, owner |
| GET /tasks/1 | — | 200, a single task |
| PATCH /tasks/1 | `{"done":true}` or `{"done":false}` | 200, updated task |
| DELETE /tasks/1 | — | 204, empty response |

The `user` role grants access only to the user's own tasks. The `admin` role grants access to all tasks and to role management. An attempt to read or change another user's task as `user` returns 404. For a website, use a single origin for the page and the API. For a desktop application an ordinary HTTPS client works. Keep the JWT in client memory. Do not embed the signing secret or the administrator password in the client.

```js
async function loadTasks(login, password) {
  const response = await fetch('/auth/login', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({login, password})
  })
  if (!response.ok) throw Error('Login failed: ' + response.status)
  const {access_token} = await response.json()
  const tasks = await fetch('/tasks', {headers: {Authorization: 'Bearer ' + access_token}})
  if (!tasks.ok) throw Error('Cannot load tasks: ' + tasks.status)
  return tasks.json()
}
```

## Storage and limits

The server processes requests sequentially. Registration closes at 200 accounts. A total of 200 tasks are available, with 1 to 512 UTF-8 bytes per title. Login and registration share a limit in each 60-second window of the process. There are 10 attempts per login and 40 for the whole server, including successful ones. When exceeded, the server responds with 429. For a public project, note that registration is open and a single client can exhaust the shared limit.

Application errors return JSON with the `error` field. Code 400 means invalid data, 401 a login error or an invalid JWT, 403 insufficient rights, 404 the object is unavailable, 405 a wrong method, 409 a taken login or the record limit, 500 a write error.

The `mitq_users` table contains the login, a salted hash, the role, the session version and the registration order. `mitq_tasks` stores the number, title, status and a reference to the owner. `mitq_meta` holds the schema version and the next free number. Passwords and JWTs are not written to the database. Passwords use PBKDF2-HMAC-SHA256 with 600 000 iterations and a separate random 16-byte salt.

For each protected request the server checks the role and session version against the users table. Changes are performed in transactions. On a write error the server returns 500 and rolls back the related changes. For backup, see the [server guide](SERVER.md).

## The auth package for your own backend

Install with `mitq install auth`, add `import auth` and call `auth.init()` before handling requests. In the editor the `jwtapi` template shows token verification. For permission checks and session revocation also use the `currentUser` function from the [example](main.mtq).

| Call | Result |
|---|---|
| `auth.init()` | Loads the cryptographic functions and the key from `MITQ_JWT_SECRET`. On error stops the program |
| `auth.validLogin(login)` | Checks the login format |
| `auth.hash(password)` | Returns a record for storage or an empty string if the password requirements are not met |
| `auth.verify(password, record)` | Verifies the password against the stored record |
| `auth.adminHash()` | Reads `MITQ_ADMIN_PASSWORD` and returns the hash. If the variable is absent, returns an empty string |
| `auth.issue(login, role, version)` | Issues a JWT. Take the login, role and integer session version from the server storage |
| `auth.claims(http.bearer())` | Verifies the signature, issuer, audience and time. Returns `[login, role, version]` or `[]`. Compare the role and version with the current user record |
| `auth.now()` | Returns Unix time in seconds |

## Your own API

Install the package with `mitq install http`. It is built into MITQ Native, no dependencies need to be downloaded. The `httpapi` template is available in the editor. A local `http.mtq` file takes priority over the installed package.

```mitq
import http

http.requireBearer()
http.listen(http.port(8081))
while true {
    request = http.accept()
    if request[0] == "GET" and request[1] == "/hello" {
        http.respond(200, http.json("Hello from MITQ"))
    } else {
        http.respond(404, http.json("Not found"))
    }
}
```

| Call | Purpose |
|---|---|
| `http.bearer()` | Get the Bearer token of the current request or an empty string. For JWT use together with `auth.claims` |
| `http.requireBearer()` | Before opening the port, read `MITQ_API_TOKEN` and enable mandatory Bearer verification for all requests of the process. Does not return the secret to the program |
| `http.port(8080)` | Get the port from `MITQ_PORT` or use the default value. Integers from 1 to 65535 are allowed |
| `http.listen(port)` | Open a single TCP server on the local address, port from 1 to 65535 |
| `http.accept()` | Wait for a request. Return the array `[method, path, query, body]`. The query string comes without the question mark. The path and parameters are not decoded |
| `http.respond(status, body)` | Send already formed JSON and close the connection. Each accepted request needs one response. Code 204 sends an empty response |
| `http.close()` | Close the active connection and the listening socket |
| `http.json(value)` | Serialize a string, finite number, boolean, `null`, array, dictionary or record. Dictionaries and records become JSON objects. For strings in JSON use this function to escape quotes and control characters |
| `http.field(body, name, fallback)` | Read a field of a JSON object. For a nested object pass `{}` as the fallback value. If the data is invalid, the field is missing, repeated or has another type, the fallback value is returned |
| `http.size(text)` | String size in UTF-8 bytes |
| `http.save(value)` | Write a data snapshot in the current directory. Return the boolean result of the write |
| `http.load(fallback)` | Read the snapshot or return the fallback value if the file is absent. On corrupted JSON loading stops |

For a response with nested data, pass a dictionary to `http.json`. Inside the request handler you can get the `user` object and return the name with a fallback value.

```mitq
user = http.field(body, "user", {})
name = getOr(user, "name", "Guest")
http.respond(200, http.json({"user": {"name": name}, "ok": true}))
```

For the body `{"user":{"name":"Ani"}}` the response is `{"user":{"name":"Ani"},"ok":true}`. The `body` value here contains the request body string. The `http.save` and `http.load` functions preserve nested dictionaries and `null` values. To tell a key with the value `null` from a missing key in a dictionary, use `has(user, "name")`. Duplicate keys inside a nested JSON object are treated as a data error. The nesting depth limit is 32, and one nested object allows up to 16 384 keys.

HTTP/1.1 is supported with a single request per connection and a Host header for localhost or 127.0.0.1. A body requires Content-Length. The limit for headers together with the request line is 8 KiB, for the body 64 KiB, for the response and snapshot 1 MiB. The socket idle timeout is 5 seconds. Streaming and cross-origin browser requests are not supported. For browser access, host the client and the API on the same origin.

Existing programs with a single `http.listen` continue to work locally without authorization. For your own service with a single shared key of 64 hexadecimal characters, enable `http.requireBearer()` before opening the socket. Do not enable it together with JWT, otherwise it blocks the public login and registration routes. The call keeps the token requirement even after `http.close()`. To change the key, restart the process.

If the response has fixed fields, declare a record and pass it to `http.json`. Only the fields are included in the JSON, without the type name. All values must support serialization.

```mitq
import http
record Status { ok: boolean, message: string? }
print http.json(Status { ok: true, message: null })
```

The program prints `{"ok":true,"message":null}`.

## Tests from the repository root

```powershell
node tests/native-http.mjs dist/mitq.exe
node tests/native-backend-tls.mjs dist/mitq.exe C:\Tools\caddy.exe
```

The first test checks SQLite, the one-time import of both JSON versions, access rights and write rollback. For PostgreSQL set `MITQ_TEST_POSTGRES=1` and the PG* parameters for a separate test database with the right to create schemas. The test creates temporary schemas with random names and deletes them on completion.

The second test uses a temporary Caddy profile and verifies the certificate only in the test client. On other systems specify the paths to the corresponding executables. Node.js is required for the tests.
