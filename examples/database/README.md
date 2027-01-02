# SQLite and PostgreSQL in MITQ Native

English · [Русский](README.ru.md)

The [notes server](main.mtq) uses `http` and `db`. The same program stores notes in a SQLite file or on a PostgreSQL server. It creates the `mitq_notes` table in the selected database itself. Switching does not move records between databases. The example has one shared Bearer token, and all its holders see the same notes. The separate MITQ Tasks example with accounts and JWT also supports SQLite and PostgreSQL and uses its own tables.

## Quick start with SQLite

Run the commands in PowerShell 7.2 or newer from the project root or from the unpacked MITQ Native. Keep the terminal open for requests.

```powershell
mitq install db
mitq install http
$env:MITQ_DATABASE_URL = 'sqlite:notes.sqlite3'
$env:MITQ_API_TOKEN = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$server = Start-Process .\dist\mitq.exe -ArgumentList 'examples/database/main.mtq' -PassThru -NoNewWindow
```

In the unpacked MITQ Native, use `.\windows-amd64\mitq.exe` instead of `.\dist\mitq.exe`. If you start the program in the current terminal, use `mitq examples/database/main.mtq` and Ctrl+C to stop it. For a standalone executable, run `mitq build examples/database/main.mtq -o Notes`. At startup it needs the same environment variables and the client library of the selected DBMS.

After the `MITQ Notes` message, send two requests. The default port is 8080 and can be changed through `MITQ_PORT` before startup.

```powershell
$url = 'http://127.0.0.1:8080/notes'
$headers = @{Authorization="Bearer $env:MITQ_API_TOKEN"}
Invoke-RestMethod $url -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body '{"title":"First note"}'
Invoke-RestMethod $url -Headers $headers
Stop-Process -Id $server.Id
```

On Linux and macOS, when the `mitq` command is available, use Bash.

```bash
mitq install db
mitq install http
export MITQ_DATABASE_URL='sqlite:notes.sqlite3'
export MITQ_API_TOKEN="$(openssl rand -hex 32)"
mitq examples/database/main.mtq &
server=$!
```

Wait for the server to start and run the following in the same terminal

```bash
url=http://127.0.0.1:8080/notes
printf 'Authorization: Bearer %s\n' "$MITQ_API_TOKEN" | curl -fsS -H @- -H 'Content-Type: application/json' --data '{"title":"First note"}' "$url"
printf 'Authorization: Bearer %s\n' "$MITQ_API_TOKEN" | curl -fsS -H @- "$url"
kill "$server"
```

`POST /notes` accepts 1 to 512 bytes of UTF-8 in the `title` field and returns 201. `GET /notes` returns an array of at most 100 titles, newest first. The `notes.sqlite3` file stays in the working directory after a restart. For a permanent service, specify an absolute path to the file and restrict permissions on the directory. The server address is local. Use HTTPS for remote requests.

## System libraries

`mitq install db` registers the built-in package without loading drivers. The library of a specific DBMS is loaded on the first connection. SQLite needs no server. PostgreSQL needs an accessible server, a created database and a libpq client library of the same architecture as the program.

| System | SQLite | PostgreSQL |
|---|---|---|
| Windows x64 | System `winsqlite3.dll` | Set `MITQ_LIBPQ` to the full path of `libpq.dll` from the PostgreSQL client programs. Keep the neighboring dependency DLLs. Without the variable, the search goes next to the executable and in System32 |
| Linux x64/ARM64 with glibc | `libsqlite3.so.0` | `libpq.so.5`. On Debian and Ubuntu both libraries are installed through `sudo apt install libsqlite3-0 libpq5` |
| macOS Intel/Apple Silicon | System `libsqlite3.dylib` | `libpq.5.dylib`. For Homebrew, after `brew install libpq` run `export MITQ_LIBPQ="$(brew --prefix libpq)/lib/libpq.5.dylib"` |

`MITQ_LIBPQ` sets an absolute path to a trusted library on any platform. The program does not call the `psql` and `sqlite3` utilities.

## Switching to PostgreSQL

Create a separate database and an application role with access to the database and its own schema. For the first run, grant the right to create a table in this schema, or create the table in advance using the SQL from the [example](main.mtq) and grant read and insert rights. Stop the previous process. In PowerShell, replace the values with your own and start the server again in the same terminal with `MITQ_API_TOKEN` already set.

```powershell
$env:MITQ_LIBPQ = 'C:\Program Files\PostgreSQL\17\bin\libpq.dll'
$env:MITQ_DATABASE_URL = 'postgresql:'
$env:PGHOST = '127.0.0.1'
$env:PGPORT = '5432'
$env:PGDATABASE = 'notes'
$env:PGUSER = 'notes_app'
$env:PGCONNECT_TIMEOUT = '5'
mitq examples/database/main.mtq
```

In Bash you can pass the address as a whole. Keep the password in the [libpq password file](https://www.postgresql.org/docs/current/libpq-pgpass.html). For a non-default location, set `PGPASSFILE`. On Unix, set `0600` permissions on this file.

```bash
export MITQ_DATABASE_URL='postgresql://notes_app@127.0.0.1:5432/notes?connect_timeout=5'
mitq examples/database/main.mtq
```

For a remote PostgreSQL with TLS, set `PGSSLMODE=verify-full`, specify the server name from the certificate and the path to the trusted certificate authority in `PGSSLROOTCERT`. [PostgreSQL connection parameters](https://www.postgresql.org/docs/current/libpq-connect.html) · [libpq environment variables](https://www.postgresql.org/docs/current/libpq-envars.html). Keep keys and passwords on the server. Do not accept the database address or the library path from an HTTP request.

## The db package in your own project

```mitq
import db

fn savePair(conn, first, second) {
    if not db.begin(conn) { return false }
    sql = "INSERT INTO contacts (name) VALUES ($1)"
    if db.exec(conn, sql, [first]) and db.exec(conn, sql, [second]) {
        if db.commit(conn) { return true }
    }
    print db.error()
    db.rollback(conn)
    return false
}

conn = db.sqlite(":memory:")
if conn == false {
    print db.error()
} else {
    if db.exec(conn, "CREATE TABLE contacts (name TEXT UNIQUE)") {
        if savePair(conn, "Alex", "David") {
            rows = db.query(conn, "SELECT name FROM contacts WHERE name = $1", ["Alex"])
            if rows == false { print db.error() } else { print rows[0][0] }
        }
    }
    db.close(conn)
}
```

| Function | Result |
|---|---|
| `db.connect()`, `db.connect(defaultUrl)` | Reads `MITQ_DATABASE_URL`. Accepts `sqlite:path`, `sqlite::memory:`, `postgresql:` for PG* parameters, `postgresql://…` or `postgres://…`. When the setting is absent, uses the passed default address or returns `false`. An invalid non-empty setting always gives an error |
| `db.sqlite(path)` | Opens or creates a file. `":memory:"` creates a temporary database inside one connection. Foreign keys are enabled, lock wait up to 3 seconds |
| `db.postgres()`, `db.postgres(connection)` | Uses the libpq settings or the given connection string, for example `"dbname=notes connect_timeout=5"` |
| `db.exec(conn, sql, params)` | Executes one statement, returns `true` or `false`. Does not return the number of changed rows |
| `db.query(conn, sql, params)` | Returns an array of rows in SELECT column order, `[]` for an empty result or `false` on error |
| `null` or `db.null()` | Both forms pass SQL NULL. To check a cell, use `rows[0][0] == null`. The call `type(null)` returns the string `"null"` |
| `db.begin(conn)`, `db.commit(conn)`, `db.rollback(conn)` | Start, commit or cancel a transaction. Return a boolean result |
| `db.error()` | The last package error, including the SQLite code or the SQLSTATE from PostgreSQL, if available. Read it before the next operation, including before rollback |
| `db.close(conn)` | Closes the connection. Closing again returns `false` |

**Connection.** On success, the connection functions return a positive connection number. Check `conn == false`, because a condition in MITQ must be boolean. Close the connection after use. The package allows up to 32 simultaneous connections per process.

**Parameters.** The `params` array can be omitted when there are no parameters. Pass values separately from SQL. Both drivers support `$1`, `$2` and so on without gaps. SQLite also accepts `?`. Use one style in a query. Allowed values are UTF-8 strings without a zero byte, finite numbers, booleans and `null`. For compatibility, `db.null()` is supported. For table and column names, choose predefined SQL variants. [SQLite binding](https://www.sqlite.org/c3ref/bind_blob.html) · [PQexecParams in PostgreSQL](https://www.postgresql.org/docs/current/libpq-exec.html).

**Reading.** All values except NULL are returned as strings. This keeps the precision of large integers and decimal numbers when passing them to JSON. For arithmetic you can call `num(rows[0][0])`, taking the precision of a MITQ number into account. Before indexing, check the result for `false` and check the array length. For binary data use `hex(column)` in SQLite or `encode(column, 'hex')` in PostgreSQL.

**Limits.** Queries are synchronous. There is no connection pool, automatic retry or streaming. SQL and a separate text field are limited to 1 MiB, parameters up to 256. A result is limited to 10,000 rows, 256 columns, 100,000 cells and 8 MiB of data. libpq receives the whole result before limit checks, so limit the selection in SQL. Use explicit transactions for several related changes. On a PostgreSQL error inside a transaction, call `db.rollback`. COPY commands with a data stream close the connection.

## Checking from the repository

`node tests/native-db.mjs dist/mitq.exe` checks SQLite in the interpreter, in the built application and through HTTP. For PostgreSQL, set `MITQ_TEST_POSTGRES=1` and the PG* parameters for a **separate test database**. The test creates the `mitq_notes` table and leaves a test record in it. On Linux or macOS, pass the path to your compiler instead of `dist/mitq.exe`.
