# Внешний доступ к MITQ Tasks по HTTPS

Клиент подключается к `https://api.example.com`. Caddy принимает TLS-соединение и передаёт запрос на локальный адрес `127.0.0.1:8080`. Для регистрации и входа JWT не требуется. Для остальных маршрутов MITQ проверяет подпись JWT, срок действия и текущие права пользователя. Сервер задач и Caddy запускаются на одной машине. Открывать порт 8080 в интернете не нужно.

[Клиентские запросы и методы API](README.ru.md) · [Caddyfile](Caddyfile) · [Правила прокси](api.caddy) · [Служба Linux](mitq-backend.service)

## 1. Подготовьте сервер

Для примера нужен Linux с systemd, glibc, OpenSSL 3 (`libcrypto.so.3`) и [установленным Caddy со службой](https://caddyserver.com/docs/install). Конфигурация проверена на Caddy 2.11.9. Направьте DNS-запись A домена на сервер. Добавьте AAAA только при рабочем IPv6. Разрешите входящие TCP-соединения на 80 и 443 в сетевом экране сервера и у провайдера. Это нужно для [автоматического HTTPS Caddy](https://caddyserver.com/docs/automatic-https).

Распакуйте `MITQ-Backend.zip` и откройте терминал в его каталоге. Для ARM64 замените `linux-amd64` на `linux-arm64`. В Debian или Ubuntu установите `libsqlite3-0` для SQLite либо `libpq5` для PostgreSQL.

**Обновление работающей службы.** Сначала остановите её командой `sudo systemctl stop mitq-backend`. Сохраните резервную копию данных и файла `/etc/mitq/backend.env`. Если в нём уже есть `MITQ_JWT_SECRET`, сохраните этот ключ. Для старой версии с общим `MITQ_API_TOKEN` замените его новым `MITQ_JWT_SECRET`, полученным через `openssl rand -hex 32`. Задайте целевую СУБД до первого запуска. Файл `/var/lib/mitq-backend/mitq-data.json` должен быть доступен службе для [однократного импорта](README.ru.md). Не запускайте старую и новую версии одновременно.

```sh
sudo install -m 0755 linux-amd64/MITQ-Backend /usr/local/bin/MITQ-Backend
sudo install -d -m 0700 /etc/mitq
sudo install -m 0644 mitq-backend.service /etc/systemd/system/mitq-backend.service
```

Только на новой установке создайте файл с ключом. Команда откажется заменить существующий файл.

```sh
sudo sh -c 'set -eC; umask 077; key=$(openssl rand -hex 32); printf "MITQ_JWT_SECRET=%s\n" "$key" > /etc/mitq/backend.env'
```

### Выбор хранилища

**SQLite.** Служба работает с `DynamicUser=yes` в каталоге `/var/lib/mitq-backend`. По умолчанию создаётся файл `mitq-data.sqlite3`. Для резервной копии остановите процесс, скопируйте каталог состояния со всеми сопутствующими файлами в защищённое место и снова запустите службу.

**PostgreSQL.** Подготовьте базу и роль согласно [руководству](README.ru.md). Через `sudoedit /etc/mitq/backend.env` добавьте строки, подставив свои параметры.

```ini
MITQ_DATABASE_URL=postgresql:
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=tasks
PGUSER=tasks_app
PGCONNECT_TIMEOUT=5
```

Для удалённого PostgreSQL укажите DNS-имя сервера, `PGSSLMODE=verify-full` и `PGSSLROOTCERT` с доступным службе файлом доверенного сертификата. TLS в Caddy защищает соединения HTTP-клиентов с API. Подключение к PostgreSQL настраивается отдельно.

Если для входа нужен пароль, создайте от имени root файл `/etc/mitq/pgpass` в [формате libpq](https://www.postgresql.org/docs/current/libpq-pgpass.html) с правами `0600`. При поддержке [LoadCredential в systemd](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#LoadCredential=ID:PATH) добавьте через `sudo systemctl edit mitq-backend` следующие строки. Служба получит собственную доступную только ей копию файла.

```ini
[Service]
LoadCredential=pgpass:/etc/mitq/pgpass
Environment=PGPASSFILE=%d/pgpass
```

Для резервного копирования используйте [pg_dump](https://www.postgresql.org/docs/current/backup-dump.html) или штатный механизм вашего сервера PostgreSQL. Включите в резервную копию все три таблицы, в том числе `mitq_meta`.

### Запуск

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now mitq-backend
sudo systemctl status mitq-backend --no-pager
```

После обновления проверьте вход и доступ к прежним задачам. Переместите исходный JSON из рабочего каталога в защищённый архив. Переключение между уже заполненными SQL-базами не переносит данные.

Для создания администратора с логином `admin` сгенерируйте пароль командой `openssl rand -hex 24`, добавьте в начало `Admin-` и сохраните пароль в менеджере паролей. Через `sudoedit /etc/mitq/backend.env` добавьте строку `MITQ_ADMIN_PASSWORD=ваш_пароль`, подставив полученное значение. Выполните `sudo systemctl restart mitq-backend`. После успешного запуска удалите строку с паролем и ещё раз перезапустите службу. Переменная учитывается только при создании администратора. Администратору назначаются только задачи старого формата без владельцев.

Проверьте, что доступ без токена закрыт. Ожидается `401` и заголовок `WWW-Authenticate: Bearer`.

```sh
curl -i http://127.0.0.1:8080/health
```

## 2. Подключите домен

Замените `api.example.com` своим DNS-именем без протокола, порта и пути. На выделенном сервере команды ниже заменят стандартный Caddyfile после сохранения резервной копии. Если Caddy уже обслуживает другие сайты, добавьте только блок сайта с `import api.caddy` в текущую конфигурацию и сохраните остальные блоки.

```sh
domain=api.example.com
sudo install -m 0644 api.caddy /etc/caddy/api.caddy
sed "s/^.*MITQ_DOMAIN.*{/$domain {/" Caddyfile | sudo tee /etc/caddy/mitq.Caddyfile >/dev/null
sudo caddy validate --config /etc/caddy/mitq.Caddyfile --adapter caddyfile
```

После успешной проверки на выделенном сервере выполните

```sh
sudo cp -n /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-mitq
sudo install -m 0644 /etc/caddy/mitq.Caddyfile /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

В шаблоне можно оставить `{$MITQ_DOMAIN}`, если переменная задана в окружении процесса Caddy. Для ручного запуска из папки конфигурации выполните `MITQ_DOMAIN=api.example.com caddy run --config Caddyfile --adapter caddyfile`. Для другого внутреннего порта задайте одинаковое значение `MITQ_PORT` обеим службам и перезапустите их. Ключ подписи нужен только процессу MITQ.

## 3. Проверьте доступ с другого компьютера

Используйте HTTPS с первого запроса и оставьте проверку сертификата включённой. Для PowerShell 7.2 или новее выполните [пример регистрации и входа](README.ru.md), заменив `$base` на `https://api.example.com`. Для Bash с curl и jq подойдёт такой тест. При повторном запуске пропустите команду регистрации. Пароль и токен передаются через стандартный ввод.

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

Без токена `/health` должен вернуть 401. После входа вы получите `{"status":"ok"}` и список задач. Пароль должен содержать от 15 до 128 печатных ASCII-символов и хотя бы одну английскую букву. JWT действует 15 минут. Не помещайте `MITQ_JWT_SECRET` в JavaScript, HTML или настольное приложение. Регистрация открыта, нагрузка обрабатывается последовательно. Перед открытием сервиса для широкой аудитории ограничьте частоту запросов на входе и оцените лимиты [примера](README.ru.md).

## 4. Смена ключа и диагностика

Для завершения всех сеансов одного пользователя вызовите `POST /auth/logout` с его JWT. Для смены ключа подписи используйте `sudoedit /etc/mitq/backend.env`, замените только значение `MITQ_JWT_SECRET` результатом `openssl rand -hex 32` и выполните `sudo systemctl restart mitq-backend`. Все ранее выданные JWT станут недействительными. Пользователям потребуется войти заново.

| Симптом | Что проверить |
|---|---|
| 401 | Логин и пароль, заголовок Authorization, срок действия JWT, часы сервера, смена роли или ключа |
| 403 | Права администратора или чужой Origin браузера. Междоменный доступ отключён |
| 409 | Занятый логин или лимит записей |
| 413 | Ограничение тела запроса в 64 КиБ |
| 429 | Подождите до следующего минутного окна входа и регистрации |
| 502 | Статус службы MITQ, настройки базы, доступность libcrypto.so.3 и библиотеки выбранной СУБД, внутренний порт и журнал `journalctl -u mitq-backend -n 50` |
| Нет сертификата | DNS, доступность портов и `journalctl -u caddy -n 50` |

## Локальная проверка TLS без домена

Запустите сервер по [локальной инструкции](README.ru.md). В другом терминале из каталога с конфигурациями выполните `caddy run --config Caddyfile.local --adapter caddyfile`. Для локального Caddy задайте тот же `MITQ_PORT`, если меняли порт. Адрес `https://localhost:8443` доступен только на этом компьютере. [Локальная конфигурация](Caddyfile.local) отключает установку корневого сертификата в систему. Для curl используйте `--cacert` с файлом `pki/authorities/local/root.crt` из [каталога данных Caddy](https://caddyserver.com/docs/conventions#data-directory).

В Linux при стандартном расположении файлов проверьте HTTPS из терминала с действующим JWT в переменной `token`.

```sh
ca="${XDG_DATA_HOME:-$HOME/.local/share}/caddy/pki/authorities/local/root.crt"
printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- --cacert "$ca" https://localhost:8443/health
```

В Windows путь к сертификату обычно начинается с `%APPDATA%\Caddy`. Для публичной службы используйте основной Caddyfile.
