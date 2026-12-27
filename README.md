# MITQ

![MITQ](brand/mitq.svg)

Название происходит от армянского слова «միտք» — «мысль». Запуск первой программы из корня проекта — `mitq main.mtq`.

MITQ — язык для консольных и оконных приложений. Команда `mitq main.mtq` запускает программу в интерпретаторе. Команда `mitq build main.mtq` компилирует её в машинный код через C11. Пакет webview использует системный веб-движок.

**[Руководство по языку](docs/guide.md)** · [Примеры](examples) · [Расширение для Cursor и VS Code](editor/mitq.vsix)

## Запуск по имени

В папке с файлом [main.mtq](main.mtq) выполните `mitq main.mtq`. Из другой папки можно передать путь, например `mitq "C:\My Scripts\main.mtq"`.

На Windows команда устанавливается один раз через `.\install.ps1` из корня проекта, если папка `%USERPROFILE%\.local\bin` уже есть в PATH. Команда использует текущий файл `dist\mitq.exe`, поэтому после пересборки повторная установка не требуется. Если перенесёте проект, обновите путь в `%USERPROFILE%\.local\bin\mitq.cmd`.

На Linux и macOS поместите подходящий исполняемый файл в каталог из PATH под именем `mitq`. Например, для Linux x64 при наличии ~/.local/bin в PATH выполните `install -m 755 dist/mitq-linux-amd64 ~/.local/bin/mitq`.

## Сборка в один файл

Команда `mitq build main.mtq` создаёт рядом с программой `main.exe` на Windows или `main` на Linux и macOS. Для сборки нужны компилятор C11 и заголовки из `src`. Для запуска готового приложения устанавливать MITQ или компилятор не нужно. После установки webview выполните `mitq build examples/estimate/main.mtq -o Estimate`, чтобы собрать пример вместе с HTML, CSS и JavaScript. [Настройка компилятора и сборка](docs/build.md).

## Менеджер пакетов и WebView

```sh
mitq install webview
mitq examples/estimate/main.mtq
mitq list
mitq examples/desktop/main.mtq
```

[Таймер MITQ Focus](examples/desktop/main.mtq) открывается в отдельном окне. На Windows оставьте WebView2Loader.dll рядом с mitq.exe. Нужен Edge WebView2 Runtime. На macOS используется WKWebView, на Linux — GTK 3 и WebKitGTK. [Установка, API, системные требования и собственные пакеты](docs/packages.md).

[Смета проекта](examples/estimate/main.mtq) показывает, как [вызывать MITQ из JavaScript и получать события](docs/bridge.md). При изменении встроенного клиента `src/webview/client.js` выполните `node src/webview/embed.mjs` перед сборкой интерпретатора.


## Функции

Запустите `mitq examples/functions.mtq`. [Пример](examples/functions.mtq) показывает, как объявить функцию, передать её как аргумент, вернуть из другой функции и вызвать из массива.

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

## Разработчикам MITQ

В [src/main.c](src/main.c) находятся лексический анализатор, разбор выражений и команд, генерация внутренних инструкций и их выполнение. Функции используют локальные переменные. Строки и массивы хранятся со счётчиками ссылок, массивы копируются при изменении.

[Генератор C](src/compiler.h) использует результат того же разбора. [Общие операции](src/runtime.h) и [поддержка нативных функций](src/native.h) компилируются вместе с программой. Для сравнения с интерпретатором запустите `node tests/test.mjs --native dist/mitq.exe`. Команда `node tests/build.mjs dist/mitq.exe` проверяет автономную сборку и импорт пакетов.

### Сборка для текущей системы

Для компиляции интерпретатора и нативных окон достаточно компилятора C11 и системного SDK. Заголовок WebView2 для Windows входит в [vendor/webview2](vendor/webview2).

Linux с glibc или macOS

```sh
cc -std=c11 -O2 -Wall -Wextra src/main.c -ldl -lm -o mitq
./mitq examples/order.mtq
```

Windows x64 с MinGW-w64 в PowerShell

```powershell
gcc -std=c11 -O2 src/main.c -lshell32 -luser32 -lole32 -luuid -lshlwapi -o mitq.exe
Copy-Item vendor/webview2/WebView2Loader.dll .
Copy-Item vendor/webview2/LICENSE.txt WebView2-LICENSE.txt
Copy-Item vendor/webview2/NOTICE.txt WebView2-NOTICE.txt
.\mitq.exe examples\order.mtq
```

### Кросс-компиляция и проверки

Установите [Zig 0.14.1](https://ziglang.org/download/) и поместите zig в PATH. На Windows запустите `.\build.ps1` для создания всех пяти сборок в dist. Для создания VSIX выполните `.\editor\build.ps1` из корня проекта в PowerShell 7.

Тесты используют Node.js 22+ и встроенные модули. Node.js не участвует в работе или сборке интерпретатора. Для проверки Windows-сборки выполните `node tests/test.mjs dist/mitq.exe`. На других ОС передайте путь к своему исполняемому файлу.

Для проверки графики соберите отдельный тестовый файл с флагом `-DMITQ_WEBVIEW_TEST` и передайте его путь команде `node tests/webview.mjs`. Этот режим закрывает окна после загрузки и предназначен только для тестов. [Конфигурация CI](.github/workflows/test.yml) содержит команды для трёх ОС.
