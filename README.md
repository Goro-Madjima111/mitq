# MITQ

![MITQ](brand/mitq.svg)

Название происходит от армянского слова «միտք» — «мысль». Запуск первой программы из корня проекта — `mitq main.mtq`.

MITQ — язык для консольных и оконных приложений. Команда `mitq main.mtq` запускает программу в интерпретаторе. Команда `mitq build main.mtq` напрямую генерирует машинный код x86-64 или ARM64. Пакет webview использует системный веб-движок.

**[Руководство по языку](docs/guide.md)** · [Примеры](examples) · [Расширение для Cursor и VS Code](editor/mitq.vsix)

## Самостоятельная консольная версия

[MITQ Native](docs/native.md) для Windows x64, Linux x64 и Linux ARM64 умеет собирать себя и приложения без C, Zig и готовых нативных шаблонов. В [отдельном архиве](MITQ-native.zip) лежат только консольные сборки, исходники для самосборки, примеры и руководство. Эта версия пока не включает WebView и команды менеджера пакетов. Основная версия с поддержкой macOS и WebView остаётся доступна.

В рабочем каталоге Windows выполните

```powershell
.\dist\mitq-native.exe examples\dispatch.mtq
.\dist\mitq-native.exe build examples\dispatch.mtq -o Dispatch
.\Dispatch.exe
```

Для редактирования генератора используйте [backend.mtq](compiler/native/backend.mtq), [arm64.mtq](compiler/native/arm64.mtq) и [kernel.mtq](compiler/native/kernel.mtq). Сценарий `.\compiler\native\build.ps1` объединяет их с общим парсером и интерпретатором и запускает предыдущий MITQ Native. Параметр `-Target` выбирает Linux x64 (0), Windows x64 (1) или Linux ARM64 (2). При сборке для текущей платформы скрипт сравнивает два поколения. Команда `node tests/freestanding.mjs` проверяет независимость от основной поставки. Для обновления архива выполните `.\compiler\native\package.ps1`.

## Запуск по имени

В папке с файлом [main.mtq](main.mtq) выполните `mitq main.mtq`. Из другой папки можно передать путь, например `mitq "C:\My Scripts\main.mtq"`.

На Windows команда устанавливается один раз через `.\install.ps1` из корня проекта, если папка `%USERPROFILE%\.local\bin` уже есть в PATH. Команда использует текущий файл `dist\mitq.exe`, поэтому после пересборки повторная установка не требуется. Если перенесёте проект, обновите путь в `%USERPROFILE%\.local\bin\mitq.cmd`.

На Linux и macOS поместите подходящий исполняемый файл в каталог из PATH под именем `mitq`. Например, для Linux x64 при наличии ~/.local/bin в PATH выполните `install -m 755 dist/mitq-linux-amd64 ~/.local/bin/mitq`.

## Сборка в один файл

Команда `mitq build main.mtq` создаёт рядом с программой `main.exe` на Windows или `main` на Linux и macOS. В версии из `dist` уже есть генератор кода и библиотека времени выполнения. Zig, GCC и заголовки C для сборки программ MITQ не нужны. После установки webview выполните `mitq build examples/estimate/main.mtq -o Estimate`, чтобы собрать пример вместе с HTML, CSS и JavaScript. [Сборка и системные требования](docs/build.md).

## Самокомпиляция

[Компилятор написан на MITQ](compiler/compiler.mtq). Готовый `mitqc` может собрать следующую версию из одного файла исходников. На Windows из корня проекта выполните

```powershell
.\dist\mitqc.exe build compiler\compiler.mtq -o mitqc-next
.\mitqc-next.exe build examples\functions.mtq -o Functions
.\Functions.exe
```

Для самой первой сборки на любой поддерживаемой платформе используйте `mitq build compiler/compiler.mtq -o mitqc`. [Как проверить самосборку и изменить компилятор](docs/selfhost.md).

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

[Исходный код на MITQ](compiler/compiler.mtq) содержит общий лексер и парсер, интерпретатор, генераторы x86-64 и ARM64, сборщик образов приложений и обработчики вызовов из WebView для скриптов. Изменение этого файла можно проверить без C и Zig. Из корня проекта в Windows выполните

```powershell
.\dist\mitq.exe build compiler/compiler.mtq -o mitq-next
.\mitq-next.exe examples/order.mtq
.\mitq-next.exe build examples/functions.mtq -o Functions
.\Functions.exe
```

[Самосборка на всех платформах](docs/selfhost.md) описывает передачу готовых шаблонов между поколениями. Файлы из старых выпусков могут не поддерживать новый служебный интерфейс. Используйте исполняемый файл из того же выпуска, что и исходник.

Для обновления исполняемого файла текущей платформы в `dist` запустите `.\build.ps1` из PowerShell 7. Сценарий сравнит два поколения и проверит запуск примера перед заменой файлов. В Linux и macOS сначала выдайте файлу своей платформы право на запуск через `chmod +x`.

### Пересборка системного слоя

В [src/runner.c](src/runner.c) и подключаемых заголовках остаётся код на C для работы с памятью, значениями, файлами, пакетами и системными WebView. Для выпуска пяти вариантов из Windows запустите `.\build.ps1 -RebuildRuntime`. Нужны готовый `dist/mitq.exe` с командой `emit` и [Zig 0.14.1](https://ziglang.org/download/). Сценарий получает машинный код из MITQ, собирает нативные шаблоны и сравнивает два поколения Windows-компилятора.

Для локальной сборки через GCC или Clang см. [команды CI](.github/workflows/test.yml). Команда `emit compiler/compiler.mtq 1 seed.code seed.data` создаёт два файла для встраивания при компоновке. Выберите 0 для x86-64 Linux/macOS, 1 для Windows x64 или 2 для ARM64 Linux/macOS. При локальной сборке без встроенного набора шаблонов держите `mitq.rt` и `mitqc.rt` рядом с программой.

### Проверки

Из корня проекта выполните с Node.js 22+ и укажите исполняемый файл своей платформы.

```powershell
node tests/test.mjs dist/mitq.exe
node tests/selfhost.mjs dist/mitq.exe
```

Вторая команда проверяет повторяемость самосборки, сравнивает результаты интерпретации и нативных программ, проверяет генерацию кода и заголовки Mach-O. Для проверки графики соберите `testview` с шаблонами по инструкциям CI и передайте путь к нему команде `node tests/webview.mjs`. Тестовые окна закрываются автоматически.
