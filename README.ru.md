# MITQ

Русский · [English](README.md)

![MITQ](brand/mitq.svg)

Название происходит от армянского слова «միտք» — «мысль». Запуск первой программы из корня проекта — `mitq main.mtq`.

MITQ — язык для консольных и оконных приложений. Команда `mitq main.mtq` запускает программу в интерпретаторе. Команда `mitq build main.mtq` напрямую генерирует машинный код x86-64 или ARM64. Пакет webview использует системный веб-движок.

**[Руководство по языку](docs/guide.ru.md)** · [Дорожная карта](docs/roadmap.ru.md) · [Примеры](examples) · [Расширение для Cursor и VS Code](editor/mitq.vsix)

## MITQ Native

[MITQ Native](docs/native.ru.md) используется по умолчанию на Windows x64, Linux x64 и ARM64, macOS Intel и Apple Silicon. Компилятор, менеджер пакетов и сборщик мусора написаны на MITQ. Сборка приложений и самосборка обходятся без C и Zig. [Скачать архив](MITQ-native.zip) с готовыми программами, исходниками для самосборки и примерами.

Для окон нужен системный веб-движок. На Linux MITQ Native напрямую вызывает GTK 3 и WebKitGTK 4.1 или 4.0. В Ubuntu 24.04 установите `sudo apt install libwebkit2gtk-4.1-0`. Версии macOS экспериментальные. [Требования и команды установки](docs/packages.ru.md).

## Запуск по имени

В папке с файлом [main.mtq](main.mtq) выполните `mitq main.mtq`. Из другой папки можно передать путь, например `mitq "C:\My Scripts\main.mtq"`.

На Windows команда устанавливается один раз через `.\install.ps1` из корня проекта, если папка `%USERPROFILE%\.local\bin` уже есть в PATH. Команда использует текущий файл `dist\mitq.exe`, поэтому после пересборки повторная установка не требуется. Если перенесёте проект, обновите путь в `%USERPROFILE%\.local\bin\mitq.cmd`.

На Linux и macOS поместите подходящий исполняемый файл в каталог из PATH под именем `mitq`. Например, для Linux x64 при наличии ~/.local/bin в PATH выполните `install -m 755 dist/mitq-linux-amd64 ~/.local/bin/mitq`.

## Сборка в один файл

Команда `mitq build main.mtq` создаёт рядом с программой `main.exe` на Windows или `main` на Linux и macOS. MITQ создаёт исполняемый файл напрямую. Zig, GCC и заголовки C для сборки программ MITQ не нужны. После установки webview выполните `mitq build examples/estimate/main.mtq -o Estimate`, чтобы собрать пример вместе с HTML, CSS и JavaScript. [Сборка и системные требования](docs/build.ru.md).

## Самокомпиляция

[Компилятор написан на MITQ](compiler/native). Готовый `mitqc` может собрать следующую версию из одного файла исходников. На Windows из корня проекта выполните

```powershell
.\dist\mitqc.exe build dist\mitq-native.exe.mtq -o mitqc-next
.\mitqc-next.exe build examples\functions.mtq -o Functions
.\Functions.exe
```

[Как проверить самосборку и изменить компилятор](docs/selfhost.ru.md).

## HTTP API и HTTPS

Пакеты `http` и `auth` позволяют писать на MITQ серверы для сайтов и настольных приложений. [Сервер задач](examples/backend/main.mtq) показывает регистрацию, вход по паролю, JWT на 15 минут, роли `user` и `admin` и разделение данных между пользователями.

Установите пакеты командами `mitq install http`, `mitq install auth` и `mitq install db`. Для новой базы задайте `MITQ_JWT_SECRET` из 64 случайных шестнадцатеричных символов. При переносе существующих пользователей сохраните их прежний ключ подписи. По умолчанию сервер использует SQLite (`mitq-data.sqlite3`). Для PostgreSQL задайте `MITQ_DATABASE_URL` до первого запуска. Запустите `mitq examples/backend/main.mtq`. Локальный адрес по умолчанию — `127.0.0.1:8080`. При обновлении с общего токена сделайте резервную копию данных и создайте новый секрет. Ключ подписи остаётся на сервере.

[Локальный запуск и запросы](examples/backend/README.ru.md) · [HTTPS через Caddy и запуск в systemd](examples/backend/SERVER.ru.md) · [Готовые сборки для пяти платформ](MITQ-Backend.zip)

Для обновления архива сервера из исходников выполните `.\build.ps1 -All`, затем `.\compiler\native\package-backend.ps1`. Для проверки HTTPS нужен Caddy, например `node tests/native-backend-tls.mjs dist/mitq.exe C:\Tools\caddy.exe`.

## SQLite и PostgreSQL

Выполните `mitq install db` для работы с SQL. Для [API заметок](examples/database/README.ru.md) также нужен `mitq install http`. Выберите базу через `MITQ_DATABASE_URL` и задайте `MITQ_API_TOKEN` для доступа к этому примеру. Один исполняемый файл работает с обеими СУБД.

```mitq
import db

conn = db.sqlite(":memory:")
if conn == false {
    print db.error()
} else {
    print db.query(conn, "SELECT $1 + $2", [20, 22])
    db.close(conn)
}
```

[Подключение, параметры запросов и транзакции](examples/database/README.ru.md) · [Код сервера](examples/database/main.mtq)

## Менеджер пакетов и WebView

```sh
mitq install webview
mitq examples/estimate/main.mtq
mitq list
mitq examples/desktop/main.mtq
mitq examples/desk/main.mtq
```

[MITQ Desk](examples/desk/README.ru.md) — [мини-рабочий стол](docs/desk.png) с окнами, меню «Пуск», задачами, заметками, калькулятором, таймером и пиксельным редактором. Для сборки в один EXE без консольного окна запустите `.\examples\desk\build.ps1` из корня проекта на Windows.

[Таймер MITQ Focus](examples/desktop/main.mtq) открывается в отдельном окне. На Windows оставьте WebView2Loader.dll рядом с mitq.exe. Нужен Edge WebView2 Runtime. На macOS используется WKWebView, на Linux — GTK 3 и WebKitGTK. [Установка, API, системные требования и собственные пакеты](docs/packages.ru.md).

[Смета проекта](examples/estimate/main.mtq) показывает, как [вызывать MITQ из JavaScript и получать события](docs/bridge.ru.md). Изменения клиента `src/webview/client.js` подхватываются при пересборке Native.


## Типы и преобразования

```mitq
price = "12.50"
if type(price) == "string" {
    price = num(price)
}
if price != null {
    print "Price: " + str(price)
}
```

`type` возвращает название типа, `num` преобразует значение в число, `str` — в строку. Значение `null` обозначает отсутствие данных. Запустите `mitq examples/types.mtq`, чтобы увидеть, как [пример](examples/types.mtq) различает нулевую цену и неизвестную. [Таблица типов и правила преобразования](docs/guide.ru.md#отсутствующее-значение-и-типы).

## Условия и операторы

```mitq
points = 7
points += 3
if points == 0 {
    print "Нет очков"
} else if points % 2 == 0 {
    print "Чётное число очков", points
} else {
    print "Нечётное число очков", points
}
```

Запустите `mitq examples/operators.mtq`, чтобы попробовать [пример с оценками](examples/operators.mtq). В [руководстве](docs/guide.ru.md#3-вычисления-и-сравнение) разобраны приоритет `%`, работа `+=` со строками и обновление элементов массива через `+=`, `-=`, `*=` и `/=`.

## Циклы

В MITQ Native есть `repeat` для заданного числа повторений, `while` для проверки условия и `for … in` для обхода массивов, ключей словарей и целочисленных диапазонов. Команды `break` и `continue` работают во всех трёх циклах.

```mitq
for score in [80, 105, 90, -1, 100] {
    if score == -1 { break }
    if score > 100 { continue }
    print score
}
```

Программа выведет 80 и 90. Запустите `mitq examples/loops.mtq`, чтобы посмотреть [полный пример](examples/loops.mtq) с подсчётом среднего, обратным отсчётом и циклом `while`. [Синтаксис и правила обхода](docs/guide.ru.md#4-условия-и-циклы).

## Строки и массивы

```mitq
name = "Աя🙂a"
print len(name), byteLen(name), name[2]  // 4 9 🙂
tags = split("web,old,api", ",")
print join(replace(tags, "old", "native"), " / ")
```

Запустите `mitq examples/sequences.mtq`. [Пример](examples/sequences.mtq) показывает поиск, замену и удаление элементов. [Руководство на русском](docs/guide.ru.md#строки-и-массивы) · [English reference](docs/guide.md#strings-and-arrays).

## Словари

```mitq
counts = {}
for name in ["Ani", "Aram", "Ani"] {
    counts[name] = getOr(counts, name, 0) + 1
}
for name in counts {
    print name, counts[name]
}
```

Программа выведет `Ani 2` и `Aram 1`. Ключи словаря — строки, порядок обхода совпадает с порядком добавления. Запустите `mitq examples/dictionaries.mtq` для [полного примера](examples/dictionaries.mtq). В [руководстве](docs/guide.ru.md#словари) описаны `has`, `getOr`, `keys`, `len`, `remove` и изменение вложенных значений.

## Функции

```mitq
fn total(price, count = 1) {
    return price * count
}

print total(250), total(250, 3)  // 250 750
```

Запустите `mitq examples/defaults.mtq`. [Параметры по умолчанию](docs/guide.ru.md#параметры-по-умолчанию) можно опускать с конца списка. Выражения для них вычисляются при вызове. Явное значение `null` сохраняется.

Запустите `mitq examples/functions.mtq`. [Пример](examples/functions.mtq) показывает, как объявить функцию, передать её как аргумент, вернуть из другой функции и вызвать из массива.

### Анонимные функции

```mitq
double = fn(x) { return x * 2 }
print double(21)  // 42
```

Запустите `mitq examples/anonymous.mtq`. В [руководстве](docs/guide.ru.md#анонимные-функции) показано, как передать функцию в модуль и вызвать её из массива.

### Лексические замыкания

```mitq
fn counter(n = 0) {
    return fn() { n += 1 return n }
}
next = counter()
print next(), next()  // 1 2
```

Каждый вызов `counter` создаёт собственное состояние. Запустите `mitq examples/closures.mtq` или откройте [руководство по замыканиям](docs/guide.ru.md#лексические-замыкания).

### Необязательные типы функций

```mitq
fn total(price: number, count: number = 1): number {
    return price * count
}
print total(250, 3)  // 750
```

Можно указать типы только для части параметров. Запись `string?` допускает строку или `null`. MITQ проверяет значения при вызове и возврате. [Правила типизации](docs/guide.ru.md#необязательные-типы-функций) · [Пример](examples/annotations.mtq)

### Записи

```mitq
record User { name: string, age: number }
user = User { name: "Ani", age: 24 }
user.age += 1
print user.name, user.age  // Ani 25
```

MITQ проверяет типы полей при создании и изменении записи. [Руководство](docs/guide.ru.md#записи) · [Пример с вложенными записями](examples/records.mtq)

### Варианты и match

```mitq
variant Choice { Some(value: string), None }
item = Choice.Some("Ani")
print match item { Choice.Some(name) => name, Choice.None => "Guest" }  // Ani
```

Тип `Choice` описывает два случая. Если пропустить `Choice.None`, MITQ сообщит об этом до запуска. Ветвь `_` в конце обрабатывает все оставшиеся случаи. [Руководство](docs/guide.ru.md#варианты-и-match) · [Пример](examples/variants.mtq)

### Строгая статическая проверка типов

Выполните `mitq check examples/strict.mtq` для проверки без запуска. Команды `mitq --strict main.mtq` и `mitq build --strict main.mtq` проверяют типы перед запуском и сборкой. Для постоянной проверки добавьте `// @mitq-strict` в первую строку основного файла. [Руководство](docs/guide.ru.md#строгая-статическая-проверка-типов) · [Пример](examples/strict.mtq)

В VS Code и Cursor выберите **MITQ: Check Types** в палитре команд.

## Интерактивный пример

В PowerShell запустите `mitq examples\scores.mtq`. Введите имя и три оценки по одной на строке. [Программа](examples/scores.mtq) использует ввод с клавиатуры, массивы, логические операторы и функцию вычисления среднего. На Linux и macOS подставьте `examples/scores.mtq` вместо `examples/hello.mtq` в таблице ниже.

## Быстрый запуск

Откройте терминал в корне проекта и выберите команду для своей системы.

| Система | Команда |
|---|---|
| Windows x64, PowerShell | `.\dist\mitq.exe examples\hello.mtq` |
| Linux x64 | `./dist/mitq-linux-amd64 examples/hello.mtq` |
| Linux ARM64 | `./dist/mitq-linux-arm64 examples/hello.mtq` |
| macOS Apple Silicon | `./dist/mitq-darwin-arm64 examples/hello.mtq` |
| macOS Intel | `./dist/mitq-darwin-amd64 examples/hello.mtq` |

На Linux и macOS при первом запуске выдайте файлу право на исполнение, например `chmod +x dist/mitq-linux-amd64`. Архитектуру покажет `uname -m`. Для x86_64 выбирайте amd64, для aarch64 или arm64 выбирайте arm64.

Для подсветки откройте палитру команд редактора, выберите **Extensions: Install from VSIX...** и укажите `editor/mitq.vsix`. Если редактор уже показывает MITQ для файлов .mtq, этот шаг можно пропустить.

## Разработка и проверка

В PowerShell 7 из корня проекта выполните

```powershell
.\build.ps1
node tests/freestanding.mjs
node tests/native-images.mjs
node tests/native-http.mjs dist/mitq.exe
node tests/native-db.mjs dist/mitq.exe
node tests/native-https.mjs dist/mitq.exe
node tests/native-webview.mjs dist/mitq.exe
```

Для Unix укажите путь к своей сборке из таблицы. Тест HTTPS использует локальный сервер и временный сертификат, для него нужен OpenSSL. Оконные тесты требуют графического сеанса. Node.js используется для тестов.

Команда `.\build.ps1 -All` собирает все пять вариантов. Сценарий `.\compiler\native\package.ps1` выпускает MITQ-native.zip. Сценарий `.\package.ps1` создаёт архив всего проекта, включая историческую версию. Старые бинарники хранятся в `dist/legacy`. Опции `-Legacy` и `-RebuildRuntime` относятся только к этой версии. Они не участвуют в сборке Native.
