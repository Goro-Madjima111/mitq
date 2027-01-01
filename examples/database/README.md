# SQLite и PostgreSQL в MITQ Native

[Сервер заметок](main.mtq) использует `http` и `db`. Одна и та же программа сохраняет заметки в файле SQLite или на сервере PostgreSQL. Она сама создаёт таблицу `mitq_notes` в выбранной базе. Переключение не переносит записи между базами. У примера один общий Bearer-токен, все его владельцы видят одни и те же заметки. Отдельный пример MITQ Tasks с учётными записями и JWT также поддерживает SQLite и PostgreSQL, используя отдельные таблицы.

## Быстрый старт с SQLite

Из корня проекта или распакованного MITQ Native выполните команды в PowerShell 7.2 или новее. Сохраните терминал открытым для запросов.

```powershell
mitq install db
mitq install http
$env:MITQ_DATABASE_URL = 'sqlite:notes.sqlite3'
$env:MITQ_API_TOKEN = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$server = Start-Process .\dist\mitq.exe -ArgumentList 'examples/database/main.mtq' -PassThru -NoNewWindow
```

В распакованном MITQ Native вместо `.\dist\mitq.exe` укажите `.\windows-amd64\mitq.exe`. Если запускаете программу в текущем терминале, используйте `mitq examples/database/main.mtq` и Ctrl+C для остановки. Для самостоятельного исполняемого файла выполните `mitq build examples/database/main.mtq -o Notes`. При запуске ему нужны те же переменные среды и клиентская библиотека выбранной СУБД.

После сообщения `MITQ Notes` отправьте два запроса. Порт по умолчанию 8080 можно изменить через `MITQ_PORT` до запуска.

```powershell
$url = 'http://127.0.0.1:8080/notes'
$headers = @{Authorization="Bearer $env:MITQ_API_TOKEN"}
Invoke-RestMethod $url -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body '{"title":"Первая заметка"}'
Invoke-RestMethod $url -Headers $headers
Stop-Process -Id $server.Id
```

На Linux и macOS при доступной команде `mitq` используйте Bash.

```bash
mitq install db
mitq install http
export MITQ_DATABASE_URL='sqlite:notes.sqlite3'
export MITQ_API_TOKEN="$(openssl rand -hex 32)"
mitq examples/database/main.mtq &
server=$!
```

Дождитесь запуска и выполните в том же терминале

```bash
url=http://127.0.0.1:8080/notes
printf 'Authorization: Bearer %s\n' "$MITQ_API_TOKEN" | curl -fsS -H @- -H 'Content-Type: application/json' --data '{"title":"Первая заметка"}' "$url"
printf 'Authorization: Bearer %s\n' "$MITQ_API_TOKEN" | curl -fsS -H @- "$url"
kill "$server"
```

`POST /notes` принимает от 1 до 512 байт UTF-8 в поле `title` и возвращает 201. `GET /notes` возвращает массив из не более 100 названий, сначала новые. Файл `notes.sqlite3` остаётся в рабочем каталоге после перезапуска. Для постоянного сервиса укажите абсолютный путь к файлу и ограничьте права на каталог. Адрес сервера локальный. Для удалённых запросов используйте HTTPS.

## Системные библиотеки

`mitq install db` регистрирует встроенный пакет без загрузки драйверов. Библиотека конкретной СУБД загружается при первом подключении. Для SQLite сервер не требуется. Для PostgreSQL нужны доступный сервер, созданная база и клиентская библиотека libpq той же архитектуры, что и программа.

| Система | SQLite | PostgreSQL |
|---|---|---|
| Windows x64 | Системная `winsqlite3.dll` | Задайте `MITQ_LIBPQ` с полным путём к `libpq.dll` из клиентских программ PostgreSQL. Сохраните соседние DLL зависимостей. Без переменной поиск идёт рядом с исполняемым файлом и в System32 |
| Linux x64/ARM64 с glibc | `libsqlite3.so.0` | `libpq.so.5`. В Debian и Ubuntu обе библиотеки ставятся через `sudo apt install libsqlite3-0 libpq5` |
| macOS Intel/Apple Silicon | Системная `libsqlite3.dylib` | `libpq.5.dylib`. Для Homebrew после `brew install libpq` выполните `export MITQ_LIBPQ="$(brew --prefix libpq)/lib/libpq.5.dylib"` |

`MITQ_LIBPQ` задаёт абсолютный путь к доверенной библиотеке на любой из платформ. Программа не вызывает утилиты `psql` и `sqlite3`.

## Переключение на PostgreSQL

Создайте отдельную базу и роль приложения с доступом к базе и своей схеме. Для первого запуска дайте право создать таблицу в этой схеме или заранее создайте её по SQL из [примера](main.mtq) и выдайте права на чтение и вставку. Остановите предыдущий процесс. В PowerShell замените значения своими и снова запустите сервер в том же терминале с заданным `MITQ_API_TOKEN`.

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

В Bash можно передать адрес целиком. Пароль оставьте в [файле паролей libpq](https://www.postgresql.org/docs/current/libpq-pgpass.html). Для нестандартного расположения укажите `PGPASSFILE`. В Unix установите права `0600` на этот файл.

```bash
export MITQ_DATABASE_URL='postgresql://notes_app@127.0.0.1:5432/notes?connect_timeout=5'
mitq examples/database/main.mtq
```

Для удалённого PostgreSQL с TLS задайте `PGSSLMODE=verify-full`, укажите имя сервера из сертификата и путь к доверенному центру сертификации в `PGSSLROOTCERT`. [Параметры подключения PostgreSQL](https://www.postgresql.org/docs/current/libpq-connect.html) · [Переменные libpq](https://www.postgresql.org/docs/current/libpq-envars.html). Ключи и пароли храните на сервере. Не принимайте адрес базы или путь к библиотеке из HTTP-запроса.

## Пакет db в своём проекте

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

| Функция | Результат |
|---|---|
| `db.connect()`, `db.connect(defaultUrl)` | Читает `MITQ_DATABASE_URL`. Принимает `sqlite:путь`, `sqlite::memory:`, `postgresql:` для параметров PG*, `postgresql://…` или `postgres://…`. При отсутствии настройки использует переданный адрес по умолчанию или возвращает `false`. Неверная непустая настройка всегда даёт ошибку |
| `db.sqlite(path)` | Открывает или создаёт файл. `":memory:"` создаёт временную базу внутри одного соединения. Включены внешние ключи, ожидание блокировки до 3 секунд |
| `db.postgres()`, `db.postgres(connection)` | Использует настройки libpq или заданную строку подключения, например `"dbname=notes connect_timeout=5"` |
| `db.exec(conn, sql, params)` | Выполняет одну команду, возвращает `true` либо `false`. Не возвращает число изменённых строк |
| `db.query(conn, sql, params)` | Возвращает массив строк в порядке столбцов SELECT, `[]` для пустого результата или `false` при ошибке |
| `null` или `db.null()` | Оба варианта передают SQL NULL. Для проверки ячейки используйте `rows[0][0] == null`. Вызов `type(null)` вернёт строку `"null"` |
| `db.begin(conn)`, `db.commit(conn)`, `db.rollback(conn)` | Начинают, фиксируют или отменяют транзакцию. Возвращают логический результат |
| `db.error()` | Последняя ошибка пакета, включая код SQLite или SQLSTATE от PostgreSQL, если доступен. Считайте её до следующей операции, в том числе до отката |
| `db.close(conn)` | Закрывает соединение. Повторное закрытие возвращает `false` |

**Подключение.** При успехе функции подключения возвращают положительный номер соединения. Проверяйте `conn == false`, поскольку условие в MITQ должно быть логическим. Закрывайте соединение после работы. Пакет допускает до 32 одновременных соединений на процесс.

**Параметры.** Массив `params` можно пропустить при отсутствии параметров. Передавайте значения отдельно от SQL. Оба драйвера поддерживают `$1`, `$2` и далее без пропусков. SQLite также принимает `?`. Используйте один стиль в запросе. Допустимы строки UTF-8 без нулевого байта, конечные числа, логические значения и `null`. Для совместимости поддерживается `db.null()`. Для имён таблиц и столбцов выбирайте заранее заданные варианты SQL. [Привязка SQLite](https://www.sqlite.org/c3ref/bind_blob.html) · [PQexecParams в PostgreSQL](https://www.postgresql.org/docs/current/libpq-exec.html).

**Чтение.** Все значения кроме NULL возвращаются строками. Это сохраняет точность больших целых и десятичных чисел при передаче в JSON. Для арифметики можно вызвать `num(rows[0][0])` с учётом точности числа MITQ. Перед обращением по индексу проверьте результат на `false` и длину массива. Для двоичных данных используйте `hex(column)` в SQLite или `encode(column, 'hex')` в PostgreSQL.

**Ограничения.** Запросы синхронные. Пула соединений, автоматического повтора и потоковой выдачи нет. SQL и отдельное текстовое поле ограничены 1 МиБ, параметров до 256. Максимум 10 000 строк, 256 столбцов, 100 000 ячеек и 8 МиБ данных на результат. libpq получает результат целиком до проверки лимитов, поэтому ограничивайте выборку в SQL. Используйте явные транзакции для нескольких связанных изменений. При ошибке PostgreSQL внутри транзакции вызовите `db.rollback`. Команды COPY с потоком данных закрывают соединение.

## Проверка из репозитория

`node tests/native-db.mjs dist/mitq.exe` проверяет SQLite в интерпретаторе, собранном приложении и через HTTP. Для PostgreSQL задайте `MITQ_TEST_POSTGRES=1` и параметры PG* для **отдельной тестовой базы**. Тест создаёт таблицу `mitq_notes` и оставляет в ней тестовую запись. На Linux или macOS передайте путь к своему компилятору вместо `dist/mitq.exe`.
