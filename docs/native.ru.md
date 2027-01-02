# MITQ Native

Английская версия — `docs/native.md` в репозитории и `README.md` в архиве MITQ Native.

В архиве находятся пять версий MITQ для Windows x64, Linux x64 и ARM64, macOS Intel и Apple Silicon. Каждая запускает сценарии и собирает исполняемые файлы для своей платформы. Для работы компилятора не нужны C, Zig, Python, Node.js или внешняя библиотека MITQ.

## Первое приложение

В Windows откройте PowerShell в корне распакованного архива.

```powershell
.\windows-amd64\mitq.exe examples\scores.mtq
.\windows-amd64\mitq.exe install webview
.\windows-amd64\mitq.exe build examples\estimate\main.mtq -o Estimate
.\Estimate.exe
```

В Linux или macOS подставьте свой каталог вместо `linux-amd64`. Для Linux ARM64 это `linux-arm64`, для Mac — `darwin-amd64` или `darwin-arm64`.

```sh
chmod +x linux-amd64/mitq
./linux-amd64/mitq examples/scores.mtq
./linux-amd64/mitq install webview
./linux-amd64/mitq build examples/estimate/main.mtq -o Estimate
./Estimate
```

Команда `mitq -` читает сценарий из стандартного ввода. Команда `mitq build main.mtq` создаёт файл рядом с исходником. Ключ `-o` задаёт другой путь. Существующий файл защищён от замены. Программа с WebView включает ресурсы из дерева каталога сценария. Храните приложение в отдельной папке без посторонних HTML, CSS, JS, изображений и шрифтов.

## Типы и преобразования

Запустите `mitq examples/types.mtq` или соберите пример командой `mitq build examples/types.mtq -o Types`. Интерпретатор и скомпилированная программа используют одинаковые правила.

- `null` обозначает отсутствие значения. Его возвращают функции без явного результата. При выводе прежнее `nil` заменено на `null`. Сравнивайте значение с `null` напрямую, например `if price == null`.
- `type(value)` возвращает одно из семи имён в виде строки — `number`, `boolean`, `string`, `array`, `dictionary`, `function` или `null`.
- `num("12.50")` даёт `12.5`, `num(true)` даёт `1`, `num(false)` даёт `0`. Пустой текст и `null` вызывают ошибку.
- `str(value)` возвращает строку в формате `print` без перевода строки. Для обмена JSON используйте `http.json`.

## Параметры по умолчанию

Запустите `mitq examples/defaults.mtq` или соберите пример командой `mitq build examples/defaults.mtq -o Defaults`. Для объявления `fn total(price, count = 1)` вызов `total(250)` передаёт в `count` единицу. Если передать `null` явно, параметр получит `null`. В обоих режимах значения для пропущенных параметров вычисляются слева направо при каждом вызове.

Запустите `mitq examples/anonymous.mtq` или соберите пример командой `mitq build examples/anonymous.mtq -o Anonymous`. Пример показывает, как передать функцию другой функции и вызвать её из массива.

Запустите `mitq examples/closures.mtq` или соберите пример командой `mitq build examples/closures.mtq -o Closures`. Два независимых счётчика выведут `1 2 11 5`. Общий кошелёк покажет `125`.

Запустите `mitq examples/annotations.mtq` или соберите пример командой `mitq build examples/annotations.mtq -o Annotations`. В обоих режимах MITQ проверяет указанные типы параметров при вызове и тип результата при возврате. Неизвестное имя типа вызывает ошибку при разборе программы.

Запустите `mitq examples/records.mtq` или соберите пример через `mitq build examples/records.mtq -o Records`. Выражение `team.owner.name` вернёт `Ani`. Изменение вложенной записи сохраняет исходного пользователя.

Запустите `mitq examples/variants.mtq` или соберите пример через `mitq build examples/variants.mtq -o Variants`. В обоих режимах MITQ до запуска проверяет, что `match` охватывает все случаи.

Выполните `mitq check examples/strict.mtq` для проверки без запуска. Команды `mitq --strict main.mtq` и `mitq build --strict main.mtq` проверяют типы перед запуском и сборкой. Для постоянной проверки добавьте `// @mitq-strict` в первую строку основного файла.

## Условия и операторы

Запустите `mitq examples/operators.mtq` или соберите программу командой `mitq build examples/operators.mtq -o Operators`. Она выведет `Grade B` и `Points 20` на отдельных строках.

В цепочке `if … else if … else` срабатывает первая подходящая ветка. Остаток `%` имеет такой же приоритет, как `*` и `/`. Операторы `+=`, `-=`, `*=` и `/=` обновляют переменные и элементы массивов. В `scores[index()] += 10` вызов `index()` происходит один раз. Строки можно соединять через `+=`.

## Циклы

Запустите `mitq examples/loops.mtq` или соберите пример командой `mitq build examples/loops.mtq -o Loops`. Результат одинаков в обоих режимах. Программа пропускает ошибочные оценки через `continue`, завершает обход через `break`, считает в обратном порядке через `for i in range(3, 0, -1)` и удваивает число в `while`.

## Строки и массивы

Запустите `mitq examples/sequences.mtq` или соберите пример командой `mitq build examples/sequences.mtq -o Sequences`. В строке `"Աя🙂a"` четыре кодовые точки Unicode и девять байт UTF-8. Для длины используйте `len`, для размера в байтах — `byteLen`. Индексы и границы срезов считаются в кодовых точках.

Для строк и массивов доступны `slice`, `find`, `contains`, `replace`, `split`, `concat` и `remove`. Функция `join` объединяет массив строк. Подробные примеры есть в `docs/guide.ru.md` и `docs/guide.md`.

## Словари

Запустите `mitq examples/dictionaries.mtq` или соберите пример командой `mitq build examples/dictionaries.mtq -o Dictionaries`. Словари доступны без установки пакетов.

```mitq
scores = {"Ani": 90, "Aram": 80}
scores["Ani"] += 5
scores["Mariam"] = 85
for name in scores { print name, scores[name] }
scores = remove(scores, "Aram")
print len(scores), keys(scores)
```

`has(scores, name)` проверяет наличие строкового ключа. `getOr(scores, name, 0)` вернёт `0` при его отсутствии. Прямое чтение отсутствующего ключа завершает программу с ошибкой. Обход `for` сохраняет порядок добавления и исходный набор ключей.

Словарь хранит пары в порядке добавления и использует хеш-таблицу для поиска по строке. При записи копируются изменяемые контейнеры на пути к значению, поэтому обновление большого словаря требует времени, пропорционального его размеру. Предыдущая версия остаётся доступна через другие переменные.

## Пакеты

```sh
mitq install examples/packages/geometry.mtq
mitq list
```

Добавьте в свой файл `main.mtq` две строки.

```mitq
import geometry
print geometry.distanceSquared(3, 4)
```

Команда `mitq main.mtq` выведет `25`. Для удаления используйте `mitq remove geometry`. Сначала проверяется модуль рядом со сценарием, далее каталог `MITQ_HOME` или `.mitq` в домашнем каталоге. Имя `webview` зарезервировано. Его установка работает без интернета. Обычные библиотеки содержат объявления функций, записей и вариантов. Для смены содержимого установленного пакета удалите предыдущую копию.

Для прямых HTTPS-ссылок нужен системный curl. В Unix используется `/usr/bin/curl`, в Windows — curl.exe из системного каталога. Для своего центра сертификации задайте `MITQ_CA_BUNDLE`. Лимит файла составляет 1 МиБ. Установка проверяет синтаксис, доверие к автору пакета проверяйте самостоятельно.

## API задач и HTTPS

Выполните `mitq install http`, `mitq install auth` и `mitq install db`. Для новой базы задайте `MITQ_JWT_SECRET` из 64 случайных шестнадцатеричных символов. При переносе существующих пользователей сохраните их прежний ключ подписи. По умолчанию сервер использует SQLite (`mitq-data.sqlite3`). Для PostgreSQL задайте `MITQ_DATABASE_URL` до первого запуска. Запустите `mitq examples/backend/main.mtq` или соберите отдельный файл командой `mitq build examples/backend/main.mtq -o Tasks`. Сервер слушает `127.0.0.1`, порт по умолчанию 8080 можно изменить через `MITQ_PORT`.

Зарегистрируйтесь через `POST /auth/register` и войдите через `POST /auth/login`. Для остальных запросов нужен выданный JWT. Пользователь видит свои задачи, администратор управляет всеми задачами и ролями. [Инструкция, примеры запросов и справочник функций](../examples/backend/README.ru.md) · [HTTPS через Caddy](../examples/backend/SERVER.ru.md).

Пакет `auth` вызывает системные библиотеки криптографии. Для Windows используется CNG, для macOS — CommonCrypto, для Linux нужны glibc и OpenSSL 3 (`libcrypto.so.3`).

## SQLite и PostgreSQL

Команда `mitq install db` регистрирует SQL-пакет. Для SQLite используются системные библиотеки Windows и macOS, в Linux с glibc нужна `libsqlite3.so.0`. Для PostgreSQL установите клиентскую библиотеку libpq подходящей архитектуры. Переменная `MITQ_LIBPQ` задаёт абсолютный путь к ней.

Установите также `mitq install http` и следуйте [инструкции к API заметок](../examples/database/README.ru.md). В архиве MITQ Native эта инструкция находится в `examples/database/README.ru.md`. Команда `mitq build examples/database/main.mtq -o Notes` собирает один сервер для обеих СУБД. Драйвер выбирается при запуске через `MITQ_DATABASE_URL`.

## WebView

Пример MITQ Desk в `examples/desk` показывает управление несколькими окнами внутри одного WebView. Установите пакет командой `mitq install webview` и запустите `mitq examples/desk/main.mtq` из корня проекта.

- В Windows нужен Edge WebView2 Runtime. Оставьте DLL загрузчика и оба текстовых файла лицензирования рядом с компилятором. В готовое приложение они включаются автоматически.
- В Linux нужны графический сеанс X11 или Wayland, системный загрузчик glibc, GTK 3 и WebKitGTK 4.1 либо 4.0. Для Ubuntu 24.04 выполните `sudo apt install libwebkit2gtk-4.1-0`. GTK и WebKitGTK загружаются при первом открытии окна. GJS и привязки GObject Introspection не требуются. Консольные приложения работают и без графических библиотек.
- В macOS MITQ Native загружает AppKit и WebKit при открытии первого окна. Код MITQ создаёт WKWebView, регистрирует делегат и обрабатывает события через Objective-C runtime. Нужен графический сеанс. Версии для Mac экспериментальные. Подпись ad hoc рассчитана на локальный запуск и не заменяет Developer ID и нотариальное заверение.

Пример `examples/estimate` передаёт данные из JS в MITQ через `mitq.call`. Перед открытием окна явно зарегистрируйте функцию через `webview.bind`. События отправляются из обработчика через `webview.emit`. Доступ к обработчикам получают только локальные страницы из `webview.file` и `webview.html`. Загружайте только доверенный локальный код. Встроенный мост не включается для `webview.url`. Окно блокирует выполнение сценария до закрытия.

## Память

Управление памятью автоматическое. Сборщик проверяет стек и глобальные переменные при вызовах функций и на границах итераций. Затем он проходит по достижимым массивам, ключам и значениям словарей, а также буферам и возвращает свободные блоки в списки повторного использования. Объекты не перемещаются. Порог первой сборки составляет 8 МиБ выделенных блоков. Дальнейший порог учитывает размер живых данных. Освобождённые блоки остаются у процесса до завершения, поэтому объём памяти в диспетчере задач может не уменьшаться. Для одноразового этапа компиляции и системных данных используется отдельная область памяти.

## Самосборка

В каждом каталоге платформы находятся программа и её исходник `compiler.mtq`. В каталоге Windows выполните

```powershell
.\mitq.exe build compiler.mtq -o next
.\next.exe build compiler.mtq -o check
(Get-FileHash .\next.exe).Hash -eq (Get-FileHash .\check.exe).Hash
```

В Linux или macOS выполните в каталоге своей платформы

```sh
./mitq build compiler.mtq -o next
./next build compiler.mtq -o check
cmp ./next ./check
```

Сравнение проверяет воспроизводимость двух поколений. Для первой сборки нужен готовый MITQ Native. Сохраняйте первую строку `// @mitq-compiler` при редактировании исходника компилятора.
