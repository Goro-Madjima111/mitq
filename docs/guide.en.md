# Programming in MITQ

[Русский](guide.md) · English · [Getting started](../README.en.md) · [Examples](../examples)

## Your first program

Save the following as `hello.mtq` in UTF-8. Run `mitq hello.mtq` in the same directory. If you have not put MITQ on your PATH, use the executable for your platform from the [installation guide](../README.en.md).

```mitq
name = "Alex"
print "Hello, " + name + "!"
```

This prints `Hello, Alex!`. Run `mitq build hello.mtq -o Hello` to produce a standalone application. On Windows run `.\Hello.exe`. On Linux or macOS run `./Hello`. Choose a fresh output name for each build because MITQ protects existing files.

## Variables and output

Assignment creates a variable or changes its value. Names are case-sensitive. Start a name with a letter or underscore and use digits only after the first character. Use `//` for a line comment or `/* ... */` for a block comment. Separate statements with line breaks or semicolons.

```mitq
price = 120
count = 3
paid = false
print "Total", price * count, "Paid", paid
```

`print` inserts spaces between arguments and ends with a newline. The example prints `Total 360 Paid false`. Use `+` to concatenate strings. Use double quotes for text. Escapes include `\n`, `\t`, `\"`, `\\`, `\u0410` and byte escapes such as `\x00`.

The language reserves `if`, `else`, `repeat`, `while`, `for`, `in`, `break`, `continue`, `fn`, `return`, `print`, `import`, `and`, `or`, `not`, `true`, `false` and `null`. Built-in function names are unavailable for user function declarations.

## Types and conversions

`type(value)` returns a string. An unknown variable is an error. Assign `null` explicitly when no value is available yet.

| Value | Result of `type` |
|---|---|
| `null` | `"null"` |
| `42`, `-2.5`, `1e3` | `"number"` |
| `true`, `false` | `"boolean"` |
| `"Hello"`, `""` | `"string"` |
| `[1, 2]` | `"array"` |
| `{"id": 1}` | `"dictionary"` |
| `len` or a user function | `"function"` |
| An instance of the [record](#records) `User` | `"User"` or a qualified name such as `"models.User"` |
| `Result.Ok(42)` or `Result.Pending` | The [variant](#variants-and-match) name `"Result"` |

```mitq
price = "12.50"
if type(price) == "string" { price = num(price) }
if price != null { print "Price " + str(price) }
print null == 0, null == false, null == ""  // false false false
```

`num` preserves numbers and converts `true` to `1` and `false` to `0`. Numeric strings can contain surrounding whitespace, a sign, a decimal point and an exponent. `num("2.5e2")` returns `250`. Empty strings, trailing junk, `null`, arrays, dictionaries and functions cause errors.

`str` returns the text that `print` would produce for a single value, without writing a newline or printing anything. `str(null)` is the string `"null"`. For JSON output use `http.json`. Older releases printed the empty function result as `nil`. It now prints as `null`. [Try the price example](../examples/types.mtq).

## Expressions

Operators in the same row associate left to right for binary expressions. Parentheses override precedence. The highest priority comes first.

| Operators | Meaning |
|---|---|
| `f(x)`, `a[i]` | Call or index |
| `-x`, `not x`, `!x` | Negate a number or invert a boolean |
| `*`, `/`, `%` | Multiply, divide, take a remainder |
| `+`, `-` | Add or subtract numbers, concatenate strings or arrays with `+` |
| `<`, `<=`, `>`, `>=` | Compare numbers |
| `==`, `!=` | Test equality or inequality |
| `and`, `&&` | Short-circuit AND |
| `or`, `\|\|` | Short-circuit OR |

Numbers use double precision. Decimal fractions can round. `0.1 + 0.2` prints `0.30000000000000004`. A nonzero remainder has the sign of the dividend. `-7 % 3` gives `-1` and `7.5 % 2` gives `1.5`. A zero divisor causes an error.

Initialize a target with `=` before using `+=`, `-=`, `*=` or `/=`. Each index is evaluated once, from left to right, before evaluating the right-hand side. These assignments also work with existing dictionary entries.

```mitq
items = [10, 20]
items[0] += 2 * 4
items += [30]
print items  // [18, 20, 30]
```

## Conditions and loops

Conditions require booleans. MITQ checks each `else if` in order and skips the remaining conditions after the first match. The final `else` is optional. Braces are required. Boolean operators stop once the result is known, so `len(items) > 0 and items[0] > 0` works for empty arrays.

```mitq
score = 85
if score >= 90 {
    print "A"
} else if score >= 80 {
    print "B"
} else {
    print "C"
}
```

`repeat n` evaluates a nonnegative integer count once. `while` checks its condition before every iteration. `break` exits the nearest loop and `continue` skips to its next iteration.

```mitq
n = 0
repeat 3 { n += 1 }
while n > 0 {
    print n
    n -= 1
}
for i in range(0, 10, 2) {
    if i == 2 { continue }
    if i >= 8 { break }
    print i
}
```

`range(stop)` starts at zero. `range(start, stop)` defaults to step one. The stop is always exclusive. For a countdown use `for i in range(3, 0, -1)`. Bounds and steps must be safe integers, and the step must be nonzero. The range form directly after `in` generates positions as needed.

`for value in source` evaluates the source once. It visits array elements, dictionary keys or Unicode code points in order. Reassigning the source variable does not change the ongoing traversal. After the loop the variable retains its last assigned value. An empty source leaves a previous value untouched.

## Functions

Declare named functions at the top level. Parameters are local to each call. Assignment creates a local unless an enclosing function already binds the name. Nested functions can read and update [captured variables](#lexical-closures). A function can read a global until it assigns a local variable with the same name. `return` exits immediately, including from nested loops. An empty return or reaching the end produces `null`.

```mitq
fn square(x) { return x * x }
fn apply(operation, value) { return operation(value) }
print apply(square, 5), apply(len, ["a", "b"])  // 25 2
```

Pass a function by name. Parentheses call it. A function can return another function, call itself recursively, or be stored in an array or dictionary. Parameters without defaults are required.

### Default parameters

Write `=` followed by an expression after a parameter name. In this example `price` is required. Omitting `count` selects one item. Omitting `total` calculates it from the price and count.

```mitq
fn receipt(price, count = 1, total = price * count) {
    return total
}

print receipt(250)          // 250
print receipt(250, 3)       // 750
print receipt(250, 3, 700)  // 700
```

Arguments are positional. Only trailing parameters with defaults may be omitted. Calls such as `receipt()`, `receipt(250, , 700)` and `receipt(250, 3, 700, 1)` are errors. Put all required parameters before the first optional one.

MITQ evaluates missing defaults at call time from left to right. Expressions can read earlier parameters and available globals, call functions or create collections. Referencing the current parameter or a later parameter in a default is a parse error. Array and dictionary literals create fresh values on each evaluation.

```mitq
fn fallback() {
    print "Choosing a default"
    return "Guest"
}

fn label(name = fallback()) { return name }
show = label
print show("Ani")  // Ani
print show(null)   // null
print show()       // Choosing a default, then Guest on a new line
```

Supplying any value, including `null`, `false`, `0` or `""`, skips evaluation of the default. The same rules apply to calls through variables, imported modules and [JavaScript](bridge.en.md).

Run `mitq examples/defaults.mtq` or build the [example](../examples/defaults.mtq) with `mitq build examples/defaults.mtq -o Defaults`. In VS Code and Cursor, version 0.22.0 of the MITQ extension provides the `fndef` snippet. Type `(` or a comma to see the full signature. Module completions insert only required arguments.

### Anonymous functions

The expression `fn(x) { return x * 2 }` creates a function without a name. Assign it to a variable, pass it as an argument or return it from another function. The body runs only when called.

```mitq
fn apply(value, transform) {
    return transform(value)
}

double = fn(x) { return x * 2 }
print double(6)                         // 12
print apply(5, fn(x) { return x * x })  // 25

steps = [double, fn(x, extra = 3) { return x + extra }]
print steps[1](steps[0](5))             // 13
print steps[1](10, 4)                   // 14
```

Here `steps[0](5)` produces 10. Then `steps[1]` adds the default value of 3. You can also call a function immediately with `print fn(x) { return x * 2 }(6)`. Omitting `return` produces `null`.

Anonymous functions can read globals and capture variables from enclosing functions. Errors inside a function report the line in its body.

#### Calling a function from a module

Save this named function in `transforms.mtq`. It calls the operation supplied by the caller.

```mitq
fn apply(value, transform) { return transform(value) }
```

Pass the operation from `main.mtq` in the same directory. Running `mitq main.mtq` prints 42.

```mitq
import transforms
print transforms.apply(21, fn(x) { return x * 2 })
```

Run the [example](../examples/anonymous.mtq) with `mitq examples/anonymous.mtq` or compile it with `mitq build examples/anonymous.mtq -o Anonymous`. In VS Code and Cursor, MITQ 0.22.0 adds the `fnanon` snippet. After `double = fn(x) { … }`, type `double(` for signature help or press F12 on a call to jump to the assignment.

### Lexical closures

A closure is a function that retains access to variables where it was created. For example, after `counter` returns, the returned function can still read and update `count`.

```mitq
fn counter(start = 0) {
    count = start
    return fn(step = 1) {
        count += step
        return count
    }
}

first = counter()
second = counter(10)
print first(), first(), second(), first(3)  // 1 2 11 5
```

Each call to `counter` creates a separate `count`. Assigning `alias = first` gives you another reference to the same counter. At the end of this example, `alias()` would return 6.

Two functions from one call can share a variable. Here `add` updates the parameter `balance` and `read` sees the new balance.

```mitq
fn wallet(balance) {
    return {
        "add": fn(amount) { balance += amount },
        "read": fn() { return balance }
    }
}

account = wallet(100)
account["add"](25)
print account["read"]()  // 125
```

**Scope rules**

- MITQ resolves names in the nearest enclosing function at the point of definition. The caller's variables have no effect. A parameter with the same name shadows the outer binding.
- Scope covers the entire function. A closure sees changes made after its creation. Both assignment and `+=` update the same captured variable.
- Inside a function, a `for` loop shares one loop variable across iterations. For independent values, call a function on each iteration that takes the value as a parameter and returns a closure.
- The garbage collector reclaims unreachable closures and captured data, including cycles.

Run [both examples](../examples/closures.mtq) with `mitq examples/closures.mtq` or compile them with `mitq build examples/closures.mtq -o Closures`. MITQ 0.22.0 for VS Code and Cursor adds the `fnclosure` snippet. Press F12 on `count` inside the closure to find the outer assignment. Type `first(` to see `step = 1`.

### Optional function types

Write a parameter type after its name and the return type after the closing parenthesis. You can omit any of the annotations. Existing unannotated code keeps its behavior.

```mitq
fn total(price: number, count: number = 1): number {
    return price * count
}

fn label(name: string? = null): string {
    if name == null { return "Guest" }
    return name
}

print total(250), total(250, 3)  // 250 750
print label(), label("Ani")      // Guest Ani
```

Nullability and argument omission are separate. A parameter declared as `name: string?` accepts a string or `null`. To **omit** the argument, supply a default such as `name: string? = null`. You can omit `count: number = 1`, but passing `null` explicitly causes an error.

| Annotation | Accepted values |
| --- | --- |
| `number`, `string`, `boolean` | A number, string or boolean respectively |
| `array`, `dictionary` | An array or dictionary. Check individual items and fields separately |
| `User`, `models.User` | An instance of the specified [record](#records) type |
| `Result`, `choices.Choice` | Any case of the specified [variant](#variants-and-match) |
| `function` | Any callable, including built-ins and closures. The signature of the callable is unchecked |
| `null` | Only `null`. Useful for functions that return no value |
| `any` or no annotation | Any value, including `null` |

The suffix `?` allows `null` as an additional argument or result value. It is redundant and rejected on `any` and `null`. Type names are lowercase.

Annotations work in modules, [WebView handlers](bridge.en.md#calls-events-and-limits), anonymous functions and closures. Here `value` stays dynamic and `transform` must be callable.

```mitq
fn apply(value, transform: function) {
    return transform(value)
}

print apply(5, fn(x: number): number { return x * x })  // 25
```

**When checks run**

1. MITQ validates type names while parsing. For example, `integer` causes an error even in an unused function.
2. At call time, MITQ processes parameters from left to right. For each parameter it evaluates a missing default first, then checks the value. A mismatch stops the call before the body runs.
3. MITQ checks the result as the function exits. A bare `return;` or reaching the end produces `null`. Both fail if the declared result is `number`.

Value checks run at runtime in the interpreter and in programs compiled with `mitq build`. Annotations leave subsequent local assignments unrestricted. Calling `total("250")` reports the line declaring `price`, the expected type `number` and the actual type `string`. Convert explicitly with `total(num("250"))`. A result mismatch points to the `return` statement or closing brace.

Run the [example](../examples/annotations.mtq) with `mitq examples/annotations.mtq` or compile it with `mitq build examples/annotations.mtq -o Annotations`. In VS Code and Cursor, MITQ 0.22.0 suggests types after `:`, shows the result type in signature help and adds the `fntyped` snippet.

### Records

A record groups a fixed set of fields. Declare a type with `record` at the top level before its first use. Give each field a type, then create a value by listing the fields by name.

```mitq
record User {
    name: string,
    age: number,
    email: string?
}

fn birthday(user: User): User {
    user.age += 1
    return user
}

ani = User { name: "Ani", age: 24, email: null }
older = birthday(ani)
print type(older), older.name  // User Ani
print ani.age, older.age       // 24 25
```

Supply every field exactly once in any order. Expressions run in the order written. The field `email: string?` accepts `null` and is still required. Use `any` to allow any value. A field can reference an earlier record or its enclosing record, for example `record Node { value: number, next: Node? }`.

Read or update a field with `older.age` or `older["age"]`. Both forms check the field name. As with arrays, updating a copy preserves the original value, including nested fields.

```mitq
record City { name: string }
record Address { city: City }

home = Address { city: City { name: "Yerevan" } }
office = home
office.city.name = "Gyumri"
print home.city.name, office.city.name  // Yerevan Gyumri
```

**When checks run**

- The parser rejects unknown field types, duplicate declarations, and extra, missing or repeated fields in a literal.
- At runtime MITQ checks field values on construction and every update. For example, `older.age = "25"` reports the field `User.age`, the expected type `number` and the actual type `string`. Convert strings explicitly with `num`.
- A record's declaration determines its type. A parameter declared as `user: User` accepts only `User`. A dictionary or a `Customer` with identical fields causes an error. Use `User?` to allow `null`.

In a [module](packages.en.md#records-in-modules) named `models.mtq` use `User`. After `import models` in the main file use `models.User`. The function `http.json` serializes records and nested records as JSON objects. JSON omits the type name. Construct records explicitly from validated input fields when reading external data.

Run the [example](../examples/records.mtq) with `mitq examples/records.mtq` or compile it with `mitq build examples/records.mtq -o Records`. MITQ 0.22.0 for VS Code and Cursor adds the `record` snippet. In the example, typing `team.owner.` suggests `name`, `age` and `email`. Press F12 on a field to open its declaration.

### Variants and match

A variant groups several possible cases into one type. Each value has exactly one active case. For example, division can produce a number, an error message, or a pending state.

```mitq
variant Result {
    Ok(value: number),
    Err(message: string),
    Pending
}

fn divide(a: number, b: number): Result {
    if b == 0 { return Result.Err("Division by zero") }
    return Result.Ok(a / b)
}

fn describe(result: Result): string {
    return match result {
        Result.Ok(value) => "Value: " + str(value),
        Result.Err(message) => "Error: " + message,
        Result.Pending => "Waiting"
    }
}

print describe(divide(12, 3))  // Value: 4
print describe(divide(12, 0))  // Error: Division by zero
print describe(Result.Pending) // Waiting
```

Declare `variant` at the top level before first use. Separate cases with commas. Arguments are positional. Write `Ok(number)` or name the field with `Ok(value: number)` for editor hints and error messages. A case without data accepts either `Result.Pending` or `Result.Pending()`.

A `match` expression yields the value after `=>` in the selected arm. For several statements, use `match` with blocks. MITQ evaluates the input once and runs only the selected arm.

```mitq
variant Event { Move(x: number, y: number), Click, Close }

for event in [Event.Move(12, 5), Event.Close] {
    match event {
        Event.Move(left, _) { print left }
        Event.Close { break }
        _ { print "Click" }
    }
}
```

This example prints `12`. The pattern `Event.Move(left, _)` binds the first field to `left` and ignores the second. Names belong to their arm and may differ from the declared field names. A standalone `_` arm handles all remaining cases and must come last.

**Checks and limits**

- MITQ checks exhaustiveness before execution. Without `_`, list every case of one type. Duplicate cases, unknown cases and incorrect field counts are errors. Adding a new case reveals which matches need updating.
- MITQ checks payload types on construction. For example, `Result.Ok("42")` is an error. At runtime `match` checks the subject's type. For `Result?` handle `null` with `if` first.
- For nested data, use another `match` in the selected arm. Cases without data compare by type and case name. For cases with data, `==` checks whether both references point to the same value.
- A [module](packages.en.md#variants-in-modules) qualifies the type name. For JSON or WebView, match the value first and return data in a supported format.

Run the [example](../examples/variants.mtq) with `mitq examples/variants.mtq` or build it with `mitq build examples/variants.mtq -o Variants`. In VS Code and Cursor, MITQ 0.23.0 suggests cases after `Result.` and parameters after `Result.Ok(`. F12 opens the case declaration. Snippets include `variant`, `match` and `matchexpr`.

### Strict static type checking

Run `mitq check main.mtq` to check a program and its imports without running the program. Success prints `OK` and exits with status 0. On the first error MITQ writes the line number and reason to standard error and exits with status 1. Use `mitq check -` to read source from standard input.

Put `// @mitq-strict` on the first line of the entry file to check it before every run and build. For a single run or build, use `--strict`. Both options apply the same rules across the program. Existing scripts keep their dynamic behavior by default.

```sh
mitq check examples/strict.mtq
mitq --strict examples/strict.mtq
mitq build --strict examples/strict.mtq -o StrictDemo
```

In this [example](../examples/strict.mtq), both the user and the email address may be missing.

```mitq
// @mitq-strict
record User {
    name: string,
    email: string?
}

fn contact(user: User?): string {
    if user == null { return "Guest" }
    if user.email != null and len(user.email) > 0 {
        return user.email
    }
    return user.name
}

print contact(User { name: "Ani", email: "ani@example.com" })
print contact(User { name: "Aram", email: null })
print contact(null)
```

The program prints `ani@example.com`, `Aram` and `Guest` on separate lines. The first branch returns if there is no user. After that branch, `user` has type `User`. The right side of `and` runs only when an email is present, so `len` receives a string.

**Try a diagnostic**

Change `return user.name` to `return user.naem` and run `mitq check` with the file path. MITQ reports the line and `[strict] Неизвестное поле User.naem` (unknown field). Returning `user.email` without checking for `null` would yield `string?` where the function promises `string`. Handle the missing value or make the return type nullable.

**What MITQ checks**

- Record construction, reads and updates, including nested fields and statically known string keys.
- Arguments, defaults, return values and paths that reach the end of a function without `return`. MITQ checks declared function bodies even if nobody calls them.
- Variant constructors, payloads bound by `match`, compatible branches, conditions, operators, loops and common built-ins.
- After `== null` and `!= null` the checker follows branches, early returns and short-circuit `and` and `or`. Assignment can invalidate an earlier check.

**Limits**

Annotations remain optional. MITQ infers types from literals, constructors, assignments and known signatures. Strict mode rejects assigning an incompatible type to a variable of known type. Unannotated function parameters and results, `any`, dynamic keys, calls without known signatures and external library data may remain dynamic. Runtime guards still check values as they enter typed functions and fields. For example, `mitq check` cannot predict whether a user's input will convert to a number.

**VS Code and Cursor**

In MITQ 0.24.0, open a saved `.mtq` file in a trusted workspace and choose **MITQ: Check Types** in the command palette. The first error appears under **Problems**. The `strict` snippet inserts the directive. Set `mitq.checkOnSave` to `strict` (default, files with the directive), `always` or `never`. If the editor cannot find the compiler, set `mitq.executablePath` to the full path to `mitq.exe` or `mitq`.

## Strings and arrays

String positions count **Unicode code points**. `byteLen` counts UTF-8 bytes. A combined emoji or an accented letter formed with a combining mark can occupy several positions. Searches are case-sensitive and use the exact sequence of code points.

```mitq
text = "Աя🙂a"
print len(text), byteLen(text), text[2]  // 4 9 🙂
print slice(text, 1, -1), find(text, "a")  // я🙂 3
for ch in text { print ch }
```

Positions start at zero. Indexing and removal require an existing nonnegative integer position. Strings are immutable. Use `for` to walk a long string in one pass. Text operations that interpret characters require valid UTF-8. `byteLen` can measure arbitrary bytes.

| Call | Behavior |
|---|---|
| `len(seq)` | Count code points, array elements or dictionary keys |
| `byteLen(text)` | Count the UTF-8 bytes of a string |
| `slice(seq, start, end)` | Take the interval from start inclusive to end exclusive. Omit end to keep the rest |
| `find(seq, value)` | Return the first index or `-1` |
| `contains(seq, value)` | Test whether at least one match exists |
| `replace(seq, old, new)` | Replace all non-overlapping matches from left to right |
| `split(seq, delimiter)` | Return an array of parts, preserving empty parts |
| `join(parts, sep)` | Join an array of strings. The default separator is empty |
| `concat(a, b)` or `a + b` | Combine two arrays or two strings |
| `remove(seq, index)` | Return a new sequence without the item at index |
| `append(items, value)` | Append one element to an array and return the result |

Negative **slice bounds** count from the end. Bounds are clamped to the available range. An end at or before the start produces an empty result. `slice([1, 2, 3], -2)` returns `[2, 3]`. Fractional indices cause an error.

```mitq
tags = split("web,old,api", ",")
updated = replace(tags, "old", "native")
pos = find(updated, "api")
if pos != -1 { updated = remove(updated, pos) }
print join(tags, " / ")     // web / old / api
print join(updated, " / ")  // web / native
```

Check `find` before using its result as an index. For strings, `find(text, "")` returns zero. `replace` requires a nonempty search string. `split(text, "")` returns individual code points, or `[]` for empty text. A nonempty delimiter preserves empty parts at both ends and between adjacent matches. Splitting by a comma does not implement CSV quoting.

```mitq
print split([1, 0, 2, 0], 0)    // [[1], [2], []]
print join(["A", "", "B"], "/")  // A//B
print replace("aaaaa", "aa", "x")  // xxa
print concat([1], [2, 3])        // [1, 2, 3]
```

Array search, splitting and replacement compare single elements using `==`. Two arrays or dictionaries compare equal only if they refer to the same object. Changes to a copy leave the previous value intact, including for nested updates. Assign the returned result whenever you want to keep a change. Convert numbers with `str` before joining. [Run the sequence example](../examples/sequences.mtq).

## Dictionaries

Keys must be strings. Values can have any type. Reading a missing key stops execution. `has` tests for a key and `getOr` supplies a fallback. A present key with value `null` is still present. Function arguments are evaluated before the call, including the fallback.

```mitq
user = {"name": "Ani", "score": 10, "city": null}
user["score"] += 5
user["active"] = true
print has(user, "city"), getOr(user, "city", "Unknown")  // true null
print getOr(user, "age", 0)  // 0
user = remove(user, "city")
for key in user { print key, user[key] }
```

`keys(user)` returns an array in insertion order. Updating an existing key keeps its position. Repeated keys in a literal keep the last value in the original position. Removing a missing key returns the original dictionary. Removing and reinserting a key moves it to the end. Nested assignment requires every intermediate key to exist.

## Input, scripts and errors

`input("Name: ")` prints an optional prompt, reads one line and removes the newline. Empty input and end of file both yield `""`. Test the string before passing it to `num`. Run `mitq examples/scores.mtq` for an interactive example.

Use `mitq -` to read a program from standard input. For example, in a POSIX shell run `printf 'print 6 * 7\n' | mitq -`. Save a file when your program needs interactive input.

MITQ parses the program before it executes. Errors go to standard error and normally return exit code 1. Runtime failures leave earlier output visible. Current diagnostic messages are mostly in Russian.

| Diagnostic | What to check |
|---|---|
| `Неизвестная переменная` | Assign the variable before reading it |
| `Индекс вне массива` | Check that the index is between zero and `len(items) - 1` |
| `Ключ не найден в словаре` | Use `has` or `getOr` |
| `Некорректное число` | Pass a complete numeric string with a decimal point |
| `Некорректный UTF-8` | Check the text encoding or use `byteLen` for raw byte counts |
| `Условие должно давать true или false` | Write a boolean comparison |
| `Неверное число аргументов` | Check the function signature |

## Packages and editor support

Run `mitq install examples/packages/geometry.mtq` and then use `import geometry` followed by `print geometry.distanceSquared(3, 4)`. A module beside the script takes precedence over an installed module. See [packages and desktop apps](packages.en.md), [the JavaScript bridge](bridge.en.md) and [native builds](build.en.md).

MITQ 0.17.0 for VS Code and Cursor adds snippets for `byteLen`, `slice`, `find`, `contains`, `replace`, `split`, `join`, `concat`, `removeitem` and `fortext`. Use Tab to move between fields. Rename older user-defined functions if their names now match a built-in.
