# Вызовы MITQ из HTML

Русский · [English](bridge.md)

Для запуска [калькулятора сметы](../examples/estimate/main.mtq) выполните из корня проекта

```sh
mitq install webview
mitq examples/estimate/main.mtq
```

Измените скидку и нажмите «Рассчитать». [JavaScript](../examples/estimate/app.js) передаёт название проекта и массив чисел функции `estimate`. Она возвращает итог для карточки и отправляет событие `calculated` для истории. При скидке 50% за 32 часа по 2 500 ₽ получится 40 000 ₽.

## Минимальное приложение

Создайте рядом два файла. В `main.mtq` зарегистрируйте функцию до открытия окна. Второй аргумент `bind` — имя функции без скобок или [анонимная функция](guide.ru.md#анонимные-функции).

```mitq
import webview

fn multiply(a, b) {
    result = a * b
    webview.emit("calculated", [a, b])
    return result
}

webview.bind("multiply", multiply)
webview.file("MITQ", "index.html")
```

В `index.html` дождитесь готовности связи. MITQ автоматически добавляет объект `window.mitq` при загрузке страницы.

```html
<!doctype html>
<meta charset="utf-8">
<button disabled>Умножить</button>
<span></span> <output></output>
<script>
function start() {
  const button = document.querySelector("button")
  const output = document.querySelector("output")
  const off = mitq.on("calculated", ([a, b]) => {
    document.querySelector("span").textContent = a + " × " + b + " = "
  })
  window.addEventListener("pagehide", off, { once: true })
  button.onclick = async () => {
    try {
      output.textContent = await mitq.call("multiply", 6, 7)
    } catch (error) {
      output.textContent = error.message
    }
  }
  button.disabled = false
}
if (window.mitq) start()
else window.addEventListener("mitq-ready", start, { once: true })
</script>
```

Запустите `mitq main.mtq`. После нажатия появится «6 × 7 = 42». При открытии файла в обычном браузере кнопка останется отключённой.

## Правила обмена

Для [типизированного обработчика](guide.ru.md#необязательные-типы-функций) зарегистрируйте `webview.bind("double", fn(x: number): number { return x * 2 })` перед открытием окна. Вызов `await mitq.call("double", 21)` вернёт 42. При передаче строки `"21"` или при неверном типе результата Promise отклоняется. Обработайте ошибку через `try/catch`. Аннотации не расширяют список допустимых форматов обмена.

Обработчик может хранить состояние между вызовами JavaScript. Добавьте этот код перед открытием окна после `import webview`.

```mitq
fn counter(n) {
    return fn(step = 1) { n += step return n }
}
webview.bind("next", counter(0))
```

В этом окне `await mitq.call("next")` вернёт 1, затем `await mitq.call("next", 3)` вернёт 4. Чтобы начать с нуля в следующем окне, зарегистрируйте новое [замыкание](guide.ru.md#лексические-замыкания) через `counter(0)`.

Для короткого обработчика добавьте `webview.bind("double", fn(x) { return x * 2 })` перед `webview.file`. В JavaScript вызов `await mitq.call("double", 21)` вернёт `42`. Функция выполняется в MITQ, а страница получает результат.

- `webview.bind(name, fn)` открывает доступ только к указанной пользовательской функции. Регистрации действуют для следующего окна. После закрытия зарегистрируйте их заново.
- `mitq.call(name, ...args)` возвращает Promise. Передайте все обязательные аргументы. Последние параметры со [значениями по умолчанию](guide.ru.md#параметры-по-умолчанию) можно опустить. Если изменить объявление выше на `fn multiply(a, b = 2)`, вызов `await mitq.call("multiply", 6)` вернёт `12`. Явный `null` передаётся как значение. Ошибки выполнения попадают в `catch`. Ожидание ответа ограничено 30 секундами.
- Передавайте строки, конечные числа, логические значения, массивы и вложенные массивы. JavaScript `null` соответствует MITQ `null`. Проверить его можно выражением `value == null`. Функция без результата возвращает в JavaScript `null`. Объекты, функции и `undefined` передавать нельзя.
- `webview.emit(name, value)` работает внутри вызванной из JavaScript функции. После успешного выполнения MITQ отправляет события по порядку до завершения Promise. При ошибке события отбрасываются. Для отмены подписки вызовите функцию, которую вернул `mitq.on`, как в примере с `off`.
- Обработчик выполняется в потоке интерфейса. Делайте расчёты короткими. Внутри обработчика нельзя запрашивать ввод с клавиатуры, открывать окна или регистрировать функции. Лимиты на вызов составляют 2 млн проверок на границах циклов и вызовов и 64 МиБ запрошенной памяти. Размер кодированного запроса или ответа ограничен 1 МиБ, глубина вложенности — 32 с учётом служебных массивов.

## Доступ к функциям

Используйте только доверенные страницы и скрипты. Любой скрипт страницы может вызвать доступные функции. Проверяйте аргументы в MITQ, выводите текст через `textContent`. Связь подключается при первой загрузке `webview.file` или `webview.html`. После перезагрузки страницы откройте окно заново. В `webview.url` доступ к MITQ отключён.

[Установка и системные требования](packages.ru.md)
