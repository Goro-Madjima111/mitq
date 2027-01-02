# Самосборка MITQ Native

Русский · [English](selfhost.en.md)

Скрипт сборки включает `compiler/native/strict.mtq` в компилятор. Анализатор проверяет промежуточные инструкции пользовательского кода до интерпретации или генерации машинного кода. Оба режима сохраняют проверки времени выполнения. После сборки выполните в репозитории `mitq check examples/strict.mtq`.

Для первой сборки нужен предыдущий MITQ Native своей платформы и полный исходник компилятора для этой же цели. Оба файла поставляются в MITQ-native.zip. В репозитории используйте пары из `dist`.

| Система | Программа | Исходник | Номер цели |
|---|---|---|---|
| Windows x64 | mitq.exe | mitq-native.exe.mtq | 1 |
| Linux x64 | mitq-linux-amd64 | mitq-native-linux-amd64.mtq | 0 |
| Linux ARM64 | mitq-linux-arm64 | mitq-native-linux-arm64.mtq | 2 |
| macOS Intel | mitq-darwin-amd64 | mitq-native-darwin-amd64.mtq | 3 |
| macOS Apple Silicon | mitq-darwin-arm64 | mitq-native-darwin-arm64.mtq | 4 |

## Windows

Из корня репозитория в PowerShell выполните

```powershell
.\dist\mitq.exe build dist\mitq-native.exe.mtq -o next
.\next.exe build dist\mitq-native.exe.mtq -o check
(Get-FileHash .\next.exe).Hash -eq (Get-FileHash .\check.exe).Hash
.\check.exe examples\functions.mtq
```

## Linux и macOS

В примере для Linux x64 замените имя платформы по таблице, если требуется.

```sh
target=linux-amd64
chmod +x dist/mitq-$target
./dist/mitq-$target build dist/mitq-native-$target.mtq -o next
./next build dist/mitq-native-$target.mtq -o check
cmp next check
./check examples/functions.mtq
```

Сравнение проверяет совпадение двух поколений. Первые строки исходника с маркером `// @mitq-compiler` включают служебные операции компилятора. Для обычных приложений маркер не нужен.

## Изменение исходников

Правьте модули в [compiler/native](../compiler/native), а не сгенерированные файлы в dist. Общие лексер, парсер и интерпретатор берутся из [compiler/compiler.mtq](../compiler/compiler.mtq). Этот файл содержит и старый генератор кода, который не включается в Native. Сценарий [build.ps1](../compiler/native/build.ps1) объединяет модули, встраивает клиент WebView и генерирует полный исходник. Первая сборка запускается предыдущим Native. Новое поколение собирает следующее. Для своей платформы сценарий дополнительно сравнивает хеши двух последовательных поколений.

```powershell
.\build.ps1
.\compiler\native\build.ps1 -Target 4
.\build.ps1 -All
.\compiler\native\package.ps1
```

Первая команда пересобирает версию для текущей системы. Вторая выпускает компилятор для Apple Silicon. Третья собирает все пять вариантов. Последняя обновляет MITQ-native.zip. Для кросс-сборки целевой компилятор создаётся на текущем компьютере. Запуск на целевой платформе проверяется отдельно.

## Проверка

- `node tests/freestanding.mjs` проверяет три поколения в отдельной папке с пустым PATH, консольные сценарии, пакеты, выделение памяти и совпадение результатов при запуске и после сборки.
- `node tests/native-images.mjs` проверяет таблицы ELF обеих версий Linux, заголовки Mach-O и хеши страниц обеих версий macOS.
- `node tests/native-webview.mjs dist/mitq.exe` проверяет локальную страницу, вызовы, события, обработку ошибок и перенос приложения без папки проекта. Для Unix укажите имя программы по таблице.
- `node tests/native-https.mjs dist/mitq.exe` проверяет HTTPS-загрузку через локальный сервер и отказ при перенаправлении на HTTP.

В Linux компилятор начинает работу без системного загрузчика. Если при запуске сценария доступен загрузчик glibc, MITQ передаёт ему тот же исполняемый файл до чтения ввода. Для этого нужен доступ к `/proc/self/exe`. Команды сборки и управления пакетами работают без этого перехода. [Генератор ELF](../compiler/native/elf.mtq) создаёт таблицы адресов и код вызова функций для System V x86-64 и AAPCS64. В графических приложениях загрузчик указан в `PT_INTERP`.

Предыдущая реализация хранится в `dist/legacy`. Её отдельные тесты используют старый генератор и шаблоны. Обычная сборка и приложения Native их не загружают.
