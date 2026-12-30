# Внешний доступ к MITQ Tasks по HTTPS

Клиент подключается к `https://api.example.com`. Caddy принимает TLS-соединение и передаёт запрос на локальный адрес `127.0.0.1:8080`. MITQ Native проверяет Bearer-токен до вызова обработчика API. Сервер задач и Caddy запускаются на одной машине. Открывать порт 8080 в интернете не нужно.

[Клиентские запросы и методы API](README.md) · [Caddyfile](Caddyfile) · [Правила прокси](api.caddy) · [Служба Linux](mitq-backend.service)

## 1. Подготовьте сервер

Для примера нужен Linux с systemd, OpenSSL и [установленным Caddy со службой](https://caddyserver.com/docs/install). Конфигурация проверена на Caddy 2.11.9. Направьте DNS-запись A домена на сервер. Добавьте AAAA только при рабочем IPv6. Разрешите входящие TCP-соединения на 80 и 443 в сетевом экране сервера и у провайдера. Это нужно для [автоматического HTTPS Caddy](https://caddyserver.com/docs/automatic-https).

Распакуйте `MITQ-Backend.zip` и откройте терминал в его каталоге. Для процессора ARM64 замените `linux-amd64` на `linux-arm64`. Команды рассчитаны на выделенный сервер без другого приложения с таким же именем.

```sh
sudo install -m 0755 linux-amd64/MITQ-Backend /usr/local/bin/MITQ-Backend
sudo install -d -m 0700 /etc/mitq
sudo sh -c 'set -eC; umask 077; key=$(openssl rand -hex 32); printf "MITQ_API_TOKEN=%s\n" "$key" > /etc/mitq/backend.env'
sudo install -m 0644 mitq-backend.service /etc/systemd/system/mitq-backend.service
sudo systemctl daemon-reload
sudo systemctl enable --now mitq-backend
sudo systemctl status mitq-backend --no-pager
```

Команда генерации откажется перезаписывать существующий файл. При повторной установке сохраните прежний ключ. Служба запускается с динамическим пользователем, а данные остаются в `/var/lib/mitq-backend/mitq-data.json` после перезапуска. Для резервного копирования остановите службу, скопируйте файл и запустите службу снова.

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

В шаблоне можно оставить `{$MITQ_DOMAIN}`, если переменная задана в окружении процесса Caddy. Для ручного запуска из папки конфигурации выполните `MITQ_DOMAIN=api.example.com caddy run --config Caddyfile --adapter caddyfile`. Для другого внутреннего порта задайте одинаковое значение `MITQ_PORT` обеим службам и перезапустите их. Токен нужен только процессу MITQ.

## 3. Проверьте доступ с другого компьютера

Получите значение из `/etc/mitq/backend.env` по защищённому административному каналу и передайте его клиенту через хранилище секретов. Для ручного теста в Bash введите только значение после знака равенства. Заголовок передаётся через stdin. Токен не попадает в URL или историю команд.

```bash
base=https://api.example.com
curl -i "$base/health"
read -rsp "Bearer token: " token
printf '\n'
printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- "$base/health"
printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- "$base/tasks"
unset token
```

Первый запрос должен вернуть `401`, второй — `{"status":"ok"}`, третий — массив задач. Используйте HTTPS с самого первого запроса. Не отключайте проверку сертификата. Не встраивайте общий секрет в HTML, JavaScript или распространяемый клиент. Пакет рассчитан на доверенные программы и небольшую последовательную нагрузку.

Для PowerShell 7 можно ввести ключ в скрытом режиме.

```powershell
$token = Read-Host 'Bearer token' -AsSecureString
Invoke-RestMethod -Uri 'https://api.example.com/tasks' -Authentication Bearer -Token $token
```

## 4. Смена токена и диагностика

Создайте новый ключ и замените файл. Если меняли порт, сохраните в файле и `MITQ_PORT`.

```sh
sudo sh -c 'set -eC; umask 077; key=$(openssl rand -hex 32); printf "MITQ_API_TOKEN=%s\n" "$key" > /etc/mitq/backend.env.new; mv /etc/mitq/backend.env.new /etc/mitq/backend.env'
sudo systemctl restart mitq-backend
```

После перезапуска передайте новый ключ клиентам. Старый ключ перестанет работать. Общий токен не позволяет отозвать доступ только для одного клиента.

| Симптом | Что проверить |
|---|---|
| 401 | Заголовок Authorization, регистр токена и перезапуск после смены ключа |
| 403 | Браузерные запросы с чужого Origin отклоняются, междоменный доступ не включён |
| 413 | Ограничение тела запроса в 64 КиБ |
| 502 | Статус службы MITQ, внутренний порт и журнал `journalctl -u mitq-backend -n 50` |
| Нет сертификата | DNS, доступность портов и `journalctl -u caddy -n 50` |

## Локальная проверка TLS без домена

Запустите сервер по [локальной инструкции](README.md). В другом терминале из каталога с конфигурациями выполните `caddy run --config Caddyfile.local --adapter caddyfile`. Для локального Caddy задайте тот же `MITQ_PORT`, если меняли порт. Адрес `https://localhost:8443` доступен только на этом компьютере. [Локальная конфигурация](Caddyfile.local) отключает установку корневого сертификата в систему. Для curl используйте `--cacert` с файлом `pki/authorities/local/root.crt` из [каталога данных Caddy](https://caddyserver.com/docs/conventions#data-directory).

В Linux при стандартном расположении файлов проверьте HTTPS из терминала с токеном.

```sh
ca="${XDG_DATA_HOME:-$HOME/.local/share}/caddy/pki/authorities/local/root.crt"
printf 'Authorization: Bearer %s\n' "$MITQ_API_TOKEN" | curl -fsS -H @- --cacert "$ca" https://localhost:8443/health
```

В Windows путь к сертификату обычно начинается с `%APPDATA%\Caddy`. Для публичной службы используйте основной Caddyfile.
