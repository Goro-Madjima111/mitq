# Programming in MITQ

[Русский](guide.ru.md) · English · [Getting started](../README.md) · [Examples](../examples)

## Your first program

Open [main.mtq](../main.mtq) or create a file in your folder. Choose UTF-8 encoding and save it. The following example can be saved as `hello.mtq`.

```mitq
name = "Alex"
print "Hello, " + name + "!"
```

Run `mitq hello.mtq` in the same directory, or `mitq main.mtq` if you saved the file under that name. If you have not put MITQ on your PATH, use the executable for your platform from the [installation guide](../README.md). On Windows at the project root, `.\dist\mitq.exe main.mtq` also works. For Linux and macOS take the command from the launch table in [README](../README.md) and replace the example path with `main.mtq`.

This prints `Hello, Alex!`. Change the value of `name`, save the file and run again. Run `mitq build hello.mtq -o Hello` to produce a standalone application. On Windows run `.\Hello.exe`. On Linux or macOS run `./Hello`. Choose a fresh output name for each build because MITQ protects existing files.

## Variables and output

Assignment creates a variable or changes its value. The type is determined by the value. Names are case-sensitive, so `price` and `Price` are two different names. Start a name with a letter or underscore and use digits only after the first character. Use `//` for a line comment or `/* ... */` for a block comment. Separate statements with line breaks or semicolons.

The language reserves `if`, `else`, `repeat`, `while`, `for`, `in`, `break`, `continue`, `fn`, `return`, `print`, `import`, `and`, `or`, `not`, `true`, `false` and `null`. Built-in function names are unavailable for user function declarations. If an older program used `while`, `for`, `in`, `break` or `continue` as names, rename them.

```mitq
price = 120
count = 3
total = price * count
paid = false
print "Total", total, "Paid", paid
```

`print` inserts spaces between arguments and ends with a newline. The example prints `Total 360 Paid false`. Use `+` to concatenate strings without a space. To output text together with a number, use a comma.

| Type | Examples | Notes |
|---|---|---|
| Number | `42`, `-2.5`, `1e3` | Double precision, fractional part with a dot |
| String | `"Hello"`, `""` | Double quotes, UTF-8 text |
| Boolean | `true`, `false` | Can be passed to `if` |

Strings support `\n` for newline, `\t` for tab, `\"` for a quote and `\\` for a backslash. Escapes include `\u0410` and byte escapes such as `\x00`. Use double quotes for text.

## Types and conversions

The language determines a value type from the value itself. Use `type` to inspect it and `num` or `str` to convert values.

### Missing value and types

Write `null` when the value is not known yet. Zero, an empty string and `false` are separate values. Assign `null` explicitly when no value is available yet.

```mitq
price = null
if price == null {
    print "The price is not known yet"
}
price = 0
print price == null, "" == null, false == null  // false false false
```

The `if` condition accepts only a boolean value. Write `if price != null` to include a zero price in the calculation. For an undeclared variable, `type(missing)` produces an error. To create a variable without a value in advance, write `price = null`.

`type(value)` returns a string with the type name. Check it with `==` or `!=`.

| Example | Result of `type(...)` |
|---|---|
| `null` | `"null"` |
| `42` or `2.5` | `"number"` |
| `true` or `false` | `"boolean"` |
| `"42"` or `""` | `"string"` |
| `[1, 2]` | `"array"` |
| `{"id": 1}` | `"dictionary"` |
| `len` or a user function name | `"function"` |
| An instance of the [record](#records) `User` | `"User"` or a qualified name such as `"models.User"` |
| `Result.Ok(42)` or `Result.Pending` | The [variant](#variants-and-match) name `"Result"` |

In a dictionary, `null` can be the value of an existing key. `getOr` uses the fallback only when the key is absent.

```mitq
user = {"city": null}
print has(user, "city"), getOr(user, "city", "Unknown")  // true null
print has(user, "age"), getOr(user, "age", 0)             // false 0
```

### Converting to number and string

`num(value)` accepts a number, a string with a number, or a boolean value. A number is preserved, `true` becomes `1` and `false` becomes `0`. Numeric strings can contain surrounding whitespace, a sign, a decimal point and an exponent. `num("2.5e2")` returns `250`. `num("")`, `num("12,5")` and `num("12px")` cause errors. For `null`, arrays, dictionaries, records and functions, conversion to a number is undefined. Trailing junk also causes an error.

```mitq
value = " 12.50 "
if type(value) == "string" {
    value = num(value)
}
print "Price " + str(value)   // Price 12.5
print num(true), num(false)  // 1 0
print num("2.5e2")           // 250
```

`str(value)` returns the text that `print` would produce for a single value, without writing a newline or printing anything. For example, `str(null)` returns the string `"null"`, and `type(str(null))` returns `"string"`. For arrays and dictionaries the result is intended for human reading. Pass data to APIs through `http.json`.

Run the full [price example](../examples/types.mtq) with `mitq examples/types.mtq`. In Cursor and VS Code, version 0.16.0 of the MITQ extension offers the templates `null`, `ifnull`, `type`, `iftype`, `num` and `str`. In the `iftype` template, press Tab after the variable name and choose a type from the list.

**Compatibility.** In older programs, the printed result of an empty function changed from `nil` to `null`. If you used `null` as a variable name or declared your own `type` and `str` functions, rename them. The call `db.null()` still works and returns `null`.

## Expressions

Operators are listed from higher priority to lower. Operators in the same row associate left to right for binary expressions. Parentheses override precedence.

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

Parentheses change the order of evaluation. Operators of the same precedence run left to right. Values of different types are considered different in equality checks.

```mitq
print 2 + 3 * 4, (2 + 3) * 4
print 5 / 2
print "5" == 5, 5 != 2
```

Result

```text
14 20
2.5
false true
```

Numbers use double precision. Fractions can round. `0.1 + 0.2` prints `0.30000000000000004`. For exact accounting of small money amounts, store whole kopecks.

### Remainder of division

The `%` operator works with integers and fractional numbers. When computing the remainder, MITQ discards the fractional part of the quotient. A nonzero remainder has the sign of the dividend. A zero divisor causes an error, as with `/`.

```mitq
print 17 % 5, -7 % 3, 7 % -3   // 2 -1 1
print 7.5 % 2                   // 1.5
print 2 + 7 % 4 * 3             // 11
print 12 % 2 == 0               // true
```

### Compound assignment

First set an initial value with `=`. The commands `+=`, `-=`, `*=` and `/=` change an existing variable, array element or dictionary value. The right side is evaluated in full. For two strings or two arrays, `+=` appends the second value to the first. These assignments also work with existing dictionary entries.

```mitq
total = 10
total += 2 * 4   // 18
total -= 3       // 15
total *= 1 + 2   // 45
total /= 3       // 15
title = "MITQ"
title += " Native"
print title, total
```

In `items[index()] += bonus()`, MITQ calls `index()` once, reads the selected element, then calls `bonus()` and writes the sum to the same index. For nested arrays, each index is evaluated once from left to right before evaluating the right-hand side. If the index is outside the array bounds, execution stops before `bonus()` is called.

```mitq
items = [10, 20]
items[0] += 2 * 4
items += [30]
print items  // [18, 20, 30]
```

## Conditions and loops

In [order.mtq](../examples/order.mtq), the program adds the prices of three items and applies a 10 percent discount when the total reaches 300.

```mitq
// What does the order cost?
price = 120
total = 0
repeat 3 {
    total = total + price
}
if total >= 300 {
    print "Total with discount", total * 0.9
} else {
    print "Total", total
}
```

The output is `Total with discount 324`. Replace `3` with `2` to see the other branch and the result `Total 240`.

- `repeat` evaluates the repetition count once before the loop. Zero skips the body. A negative or fractional number causes an error.
- `if` and `else if` accept only `true` or `false`. The `else` branch may be omitted.
- Braces are required for blocks. Inside you can write other conditions and loops.
- Condition and loop blocks use variables from the surrounding code. A variable created only inside a skipped block remains undefined.

Conditions require booleans. MITQ checks each `else if` in order and skips the remaining conditions after the first match. The final `else` is optional. Braces are required. Boolean operators stop once the result is known, so `len(items) > 0 and items[0] > 0` works for empty arrays. `repeat n` evaluates a nonnegative integer count once. `while` checks its condition before every iteration. `break` exits the nearest loop and `continue` skips to its next iteration.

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

### Several conditions

Write `else if` as two words. MITQ checks conditions from top to bottom. After the first true condition it executes its block and skips all following checks. If no condition matches, the `else` block runs when present.

```mitq
score = 85
if score >= 90 {
    print "A"
} else if score >= 80 {
    print "B"
} else if score >= 70 {
    print "C"
} else {
    print "D"
}
```

Here the program prints only `B`. In [operators.mtq](../examples/operators.mtq) the grade depends on the average score. Try changing the values in the `scores` array and run `mitq examples/operators.mtq` again.

In Cursor and VS Code with the MITQ extension, the `ifelif` template inserts the whole chain, `elif` adds a branch, and `mod` inserts an expression with `%`. For `+=`, `-=`, `*=` and `/=` use `addset`, `subset`, `mulset` and `divset` respectively. Switch between fields with Tab.

- Indentation is for readability. A semicolon between commands is optional. Comments are written after `//` or between `/*` and `*/`.

### The while loop

`while` checks its condition before every iteration. If it is immediately false, the body never runs. As in `if`, the condition must give `true` or `false`.

```mitq
count = 3
while count > 0 {
    print count
    count = count - 1
}
```

This loop prints 3, 2 and 1. `while true { ... }` suits handling server requests. Make sure that the loop should run continuously or that it can be exited.

### Iterating an array and loop control

```mitq
scores = [80, 105, 90, -1, 100]
for score in scores {
    if score == -1 { break }
    if score < 0 or score > 100 { continue }
    print score
}
```

The output is 80 and 90. The value 105 is skipped. When -1 is reached the loop ends, so the program does not read 100.

- `for` evaluates the expression after `in` once before traversal. Elements follow the original order. If you change the array or assign it a new value inside the loop, the current traversal continues over the original elements.
- Each iteration assigns the next element to the loop variable. After exit its last value is kept, including assignments from the loop body. If the array is empty, the previous value of the variable does not change, and a new name remains undefined.
- `break` ends the nearest loop. `continue` skips the rest of its body. In `while` the condition is checked again, in `for` the next element is selected, and in `repeat` the repetition already started counts.
- A nested loop handles its own `break` and `continue` independently of the outer loop. Outside a loop both commands cause an error before the program starts. The `return` command ends the entire function.

`for value in source` evaluates the source once. It visits array elements, dictionary keys or Unicode code points in order. Reassigning the source variable does not change the ongoing traversal. After the loop the variable retains its last assigned value. An empty source leaves a previous value untouched.

### Integer ranges

```mitq
for i in range(3, 0, -1) {
    print i
}
```

| Form after `in` | Values |
|---|---|
| `range(4)` | 0, 1, 2, 3 |
| `range(2, 5)` | 2, 3, 4 |
| `range(2, 8, 2)` | 2, 4, 6 |
| `range(3, 0, -1)` | 3, 2, 1 |
| `range(5, 5)` or `range(3, 0)` | Empty range |

The start defaults to 0 and the step to 1. The end bound is exclusive. If the step points away from the end bound, the body is skipped. Arguments are evaluated once from left to right and must be integers from -9007199254740991 to 9007199254740991. A zero step causes an error.

The form `range(...)` directly after `in` defines the traversal rule without creating an array. In ordinary expressions `range` remains an accessible name. To traverse an array returned by your own function `range`, use `for item in (range(3)) { print item }`.

`range(stop)` starts at zero. `range(start, stop)` defaults to step one. The stop is always exclusive. For a countdown use `for i in range(3, 0, -1)`. Bounds and steps must be safe integers, and the step must be nonzero. The range form directly after `in` generates positions as needed.

In [loops.mtq](../examples/loops.mtq) you can try all these commands. The MITQ extension for Cursor and VS Code offers the templates `while`, `for`, `forrange`, `break` and `continue`.

## Functions

Declare a function with `fn`, list the parameters in parentheses and return the result with `return`.

```mitq
fn discount(price, percent) {
    return price * (1 - percent / 100)
}

print discount(200, 15)
```

The result is 170. Named functions are declared at the top level of the file. You can call a function before its declaration, from another function or recursively. In the interpreter the call depth is limited to 128 levels. Parameters without a default value are required.

Declare named functions at the top level. Parameters are local to each call. Assignment creates a local unless an enclosing function already binds the name. Nested functions can read and update [captured variables](#lexical-closures). A function can read a global until it assigns a local variable with the same name. `return` exits immediately, including from nested loops. An empty return or reaching the end produces `null`. If the result is not needed, call the function as a separate command. For an early exit without a value write `return;`.

```mitq
fn square(x) { return x * x }
fn apply(operation, value) { return operation(value) }
print apply(square, 5), apply(len, ["a", "b"])  // 25 2
```

Pass a function by name. Parentheses call it. A function can return another function, call itself recursively, or be stored in an array or dictionary. Parameters without defaults are required.

`return` ends the call immediately, including from a loop. When a function finishes without a result it returns `null`.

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

Supplying any value, including `null`, `false`, `0` or `""`, skips evaluation of the default. The same rules apply to calls through variables, imported modules and [JavaScript](bridge.md).

Run `mitq examples/defaults.mtq` or build the [example](../examples/defaults.mtq) with `mitq build examples/defaults.mtq -o Defaults`. In VS Code and Cursor, version 0.22.0 of the MITQ extension provides the `fndef` snippet. Type `(` or a comma to see the full signature. Module completions insert only required arguments.

### Passing a function to another function

A name without parentheses denotes the function itself. Parentheses run it with the given arguments.

```mitq
fn square(x) {
    return x * x
}

fn apply(operation, value) {
    return operation(value)
}

calculate = square
print calculate(4)
print apply(square, 5)
```

The program prints 16 and 25 on separate lines. The call `apply(square, 5)` passes the function `square` into the parameter `operation`. If you write `apply(square(5), 5)`, `operation` receives the number 25, and trying to call it ends with an error.

You can also pass built-in functions; for example, `apply(len, [1, 2])` returns 2. A function can be returned through `return square`, and the result called through `choose(true)(8)`. In the array `operations = [square, len]`, the call `operations[0](3)` returns 9. A local variable or parameter with the same name takes priority over the declared function.

The full example is [functions.mtq](../examples/functions.mtq). Run `mitq examples/functions.mtq` from the project root.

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

- MITQ resolves names in the nearest enclosing function at the point of definition. The caller variables have no effect. A parameter with the same name shadows the outer binding.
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

Annotations work in modules, [WebView handlers](bridge.md#calls-events-and-limits), anonymous functions and closures. Here `value` stays dynamic and `transform` must be callable.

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
- A record declaration determines its type. A parameter declared as `user: User` accepts only `User`. A dictionary or a `Customer` with identical fields causes an error. Use `User?` to allow `null`.

In a [module](packages.md#records-in-modules) named `models.mtq` use `User`. After `import models` in the main file use `models.User`. The function `http.json` serializes records and nested records as JSON objects. JSON omits the type name. Construct records explicitly from validated input fields when reading external data.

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
- MITQ checks payload types on construction. For example, `Result.Ok("42")` is an error. At runtime `match` checks the subject type. For `Result?` handle `null` with `if` first.
- For nested data, use another `match` in the selected arm. Cases without data compare by type and case name. For cases with data, `==` checks whether both references point to the same value.
- A [module](packages.md#variants-in-modules) qualifies the type name. For JSON or WebView, match the value first and return data in a supported format.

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

Annotations remain optional. MITQ infers types from literals, constructors, assignments and known signatures. Strict mode rejects assigning an incompatible type to a variable of known type. Unannotated function parameters and results, `any`, dynamic keys, calls without known signatures and external library data may remain dynamic. Runtime guards still check values as they enter typed functions and fields. For example, `mitq check` cannot predict whether the user input will convert to a number.

**VS Code and Cursor**

In MITQ 0.24.0, open a saved `.mtq` file in a trusted workspace and choose **MITQ: Check Types** in the command palette. The first error appears under **Problems**. The `strict` snippet inserts the directive. Set `mitq.checkOnSave` to `strict` (default, files with the directive), `always` or `never`. If the editor cannot find the compiler, set `mitq.executablePath` to the full path to `mitq.exe` or `mitq`.

## Arrays

```mitq
scores = [80, 90]
scores[0] = 85
scores = append(scores, 100)
print scores, len(scores)
print scores[len(scores) - 1]
```

The first line of output is `[85, 90, 100] 3`, the second is `100`. Indexes start at zero. Only integers from 0 to length minus one are allowed. The empty array `[]` has length 0. The function `append` returns a new array, so save the result.

Arrays can contain values of different types and other arrays. When a copy is modified, the original array is preserved, including when the copy is passed to a function.

```mitq
grid = [[1, 2], [3, 4]]
copy = grid
copy[0][1] = 9
print grid[0], copy[0]
```

The result is `[1, 2] [1, 9]`. The `==` operation for arrays checks whether values refer to one array. Two separately created arrays with the same elements are considered different.

## Strings and arrays

String positions count **Unicode code points**. `len` counts code points, array elements or dictionary keys. `byteLen` counts UTF-8 bytes. One visible letter with a separate stress mark or a combined emoji can occupy several positions. Comparisons and searches are case-sensitive and use the exact sequence of code points.

```mitq
text = "Աя🙂a"
print len(text), byteLen(text), text[2]  // 4 9 🙂
print slice(text, 1, -1), find(text, "a")  // я🙂 3
for ch in text { print ch }
```

Positions start at zero. To read `text[i]` and to remove `remove(text, i)` you need an existing nonnegative integer index. Writing `text[i] = "x"` is forbidden. Strings are immutable; rebuild a string from slices if needed. When processing a long string sequentially, use `for ch in text` to traverse UTF-8 once. Text operations that interpret characters require valid UTF-8. `byteLen` can measure arbitrary bytes.

### Slices, search and replace

| Call | Behavior |
|---|---|
| `len(seq)` | Count code points, array elements or dictionary keys |
| `byteLen(text)` | Count the UTF-8 bytes of a string |
| `slice(seq, start, end)` | Take the interval from start inclusive to end exclusive. Omit end to keep the rest |
| `find(seq, value)` | Return the first index or `-1` |
| `contains(seq, value)` | Test whether at least one match exists |
| `replace(seq, old, new)` | Replace all non-overlapping matches from left to right |
| `remove(seq, i)` | Return a new string or array without the item at position i |
| `concat(a, b)` or `a + b` | Combine two arrays or two strings. For arrays, element nesting is preserved |
| `split(seq, delimiter)` | Return an array of parts, preserving empty parts |
| `join(parts, sep)` | Join an array of strings. The default separator is empty |
| `append(items, value)` | Append one element to an array and return the result |

In `slice`, negative bounds count from the end. Too large bounds are limited by the length, too small ones by zero. If the end is not greater than the start, the result is empty. Fractional indices cause an error. For example, `slice([1, 2, 3], -2)` gives `[2, 3]`.

In a string, search goes by substring. `find(text, "")` returns `0`, but for `replace` the search string must be nonempty. In an array, individual elements are compared by the rules of `==`. For nested arrays and dictionaries it matters whether values refer to the same object.

```mitq
tags = ["web", "old", "api"]
updated = replace(tags, "old", "native")
pos = find(updated, "api")
if pos != -1 { updated = remove(updated, pos) }
print tags     // [web, old, api]
print updated  // [web, native]
```

Always check the result of `find` before removing. The assignment `updated = remove(updated, pos)` saves the result. The original values are not changed by these operations. Check `find` before using its result as an index. `replace` requires a nonempty search string.

### Splitting and joining

```mitq
parts = split("a::b::::c", "::")
print join(parts, "/")             // a/b//c
print split("Ա🙂", "")             // [Ա, 🙂]
print split([1, 0, 2, 0], 0)      // [[1], [2], []]
print concat([1, 2], [3])         // [1, 2, 3]
```

`split` preserves empty parts at the edges and between adjacent delimiters. With an empty delimiter, a string is split into code points, and an empty string gives `[]`. In an array, a single value serves as the delimiter. `join(parts, sep)` accepts an array of strings. If `sep` is omitted, the separator is empty. For numbers use `str` first. Splitting by comma does not handle CSV quotes and escaping.

```mitq
print split([1, 0, 2, 0], 0)    // [[1], [2], []]
print join(["A", "", "B"], "/")  // A//B
print replace("aaaaa", "aa", "x")  // xxa
print concat([1], [2, 3])        // [1, 2, 3]
```

Array search, splitting and replacement compare single elements using `==`. Two arrays or dictionaries compare equal only if they refer to the same object. Changes to a copy leave the previous value intact, including for nested updates. Assign the returned result whenever you want to keep a change. Convert numbers with `str` before joining. [Run the sequence example](../examples/sequences.mtq).

Character operations require valid UTF-8. `byteLen` is available for counting bytes of an arbitrary string. In the MITQ 0.17.0 editor use the templates `byteLen`, `slice`, `find`, `contains`, `replace`, `split`, `join`, `concat`, `removeitem` and `fortext`. MITQ 0.17.0 for VS Code and Cursor adds snippets for `byteLen`, `slice`, `find`, `contains`, `replace`, `split`, `join`, `concat`, `removeitem` and `fortext`. Use Tab to move between fields. Rename older user-defined functions if their names now match a built-in.

## Dictionaries

A dictionary links string keys to values. An empty dictionary is created with `{}`. Inside braces separate a key and a value with a colon and pairs with commas. A key can be any expression that returns a string. Case matters, so `"id"` and `"ID"` are different keys. Values can have any type. Reading a missing key stops execution. `has` tests for a key and `getOr` supplies a fallback. A present key with value `null` is still present. Function arguments are evaluated before the call, including the fallback.

```mitq
user = {"name": "Ani", "score": 10}
user["city"] = "Yerevan"
user["score"] += 5
print user["name"], user["score"]   // Ani 15
print len(user)                     // 3
print keys(user)                    // [name, score, city]
```

| Form | Result |
|---|---|
| `user["name"]` | Read the value. If the key is absent, execution stops with an error |
| `user["name"] = "Aram"` | Add a key or replace the value |
| `has(user, "city")` | Return `true` if the key exists, even if its value is `false`, `0` or `""` |
| `getOr(user, "age", 0)` | Return the age or `0` if the key is absent. The dictionary remains unchanged |
| `len(user)` | Get the number of distinct keys |
| `keys(user)` | Get an array of keys in insertion order |
| `user = remove(user, "city")` | Save the dictionary without the key `"city"`. If it was absent, the original dictionary is returned |

The arguments of `getOr` are evaluated before the function call. If the fallback requires an expensive computation, use `if has(...)`. Operators `+=`, `-=`, `*=` and `/=` require an existing key. For counting from zero it is convenient to write `counts[name] = getOr(counts, name, 0) + 1`.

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

### Iteration and key order

```mitq
scores = {"Ani": 90, "Aram": 80}
for name in scores {
    print name, scores[name]
}
```

The program prints `Ani 90`, then `Aram 80`. The `for` loop remembers the original keys. If the loop body deletes a key that has not been visited yet, the loop still reaches it, and reading from the updated dictionary requires a `has` check. New keys do not enter the current traversal.

Rewriting a key keeps its position. In `{"a": 1, "b": 2, "a": 3}` two keys remain in the order `a`, `b`, and the value of `a` becomes `3`. If you delete a key and add it again, it moves to the end.

### Nested values and copies

```mitq
team = {"users": [{"name": "Ani", "score": 10}]}
before = team
team["users"][0]["score"] += 5
print before["users"][0]["score"], team["users"][0]["score"]  // 10 15
```

You can store numbers, strings, booleans, arrays, functions and other dictionaries. In nested assignment every intermediate key must exist. A change preserves the previous version for other variables and calling code. To pass a change out of a function, return the updated dictionary and save the result of the call. As with arrays, `==` checks whether variables point to the same object.

In the [vote counting example](../examples/dictionaries.mtq) a dictionary is created while traversing an array. Run `mitq examples/dictionaries.mtq`. In Cursor and VS Code the MITQ extension highlights keys and offers the templates `dict`, `dictset`, `fordict`, `has`, `getOr`, `keys` and `remove`. If in old code you declared functions with the names of new built-in functions, rename them.

For JSON output use [`http.json(user)`](../examples/backend/README.md). Ordinary `print user` outputs data for human reading.

## Logical operators

Use `not` for negation, `and` for simultaneous conditions and `or` for choosing at least one. You can write `!`, `&&` and `||`. Each checked operand must be a boolean value.

```mitq
items = []
if len(items) > 0 and items[0] > 0 {
    print "The first item is positive"
}
print not (2 == 3), true or false
```

The result is `true true`. When the left side is false, `and` skips the right side, so there is no access to the missing element. When the left side is true, `or` also skips the right side. Put parentheses around a comparison when negating it.

## Input, scripts and errors

### Keyboard input

Save the program in a file and run it in a terminal. Press Enter after each answer.

```mitq
name = input("Name: ")
age = num(input("Age: "))
print name, "next year you will be", age + 1
```

With answers `Alex` and `20`, the final line is `Alex next year you will be 21`. `input("Name: ")` prints an optional prompt, reads one line and removes the newline. The call `input()` without an argument reads a line without a prompt. An empty line and end of input both yield `""`. The function `num` converts numeric text to a number. Use a dot for the fractional part. Empty or invalid input causes an error. Test the string before passing it to `num`. Run `mitq examples/scores.mtq` for an interactive example.

**Practice.** Run [scores.mtq](../examples/scores.mtq) with `mitq examples\scores.mtq` in PowerShell. Enter a name and three grades, for example 90, 60 and 75, each on a new line. The program filters numbers outside the range 0–100, builds an array and calculates the average. For these grades the result is 75.

In Cursor and VS Code with the MITQ extension, start typing `fn`, `array`, `append`, `input` or `num` and choose a template from the hints. The Tab key moves the cursor between template fields.

### Running without a file

A hyphen instead of a filename means the interpreter reads code until the end of standard input.

```powershell
'print 6 * 7' | .\dist\mitq.exe -
```

```sh
echo 'print 6 * 7' | ./dist/mitq-linux-amd64 -
```

Both commands print 42. When running through the hyphen, the entire input stream is occupied by source code. To work with `input`, run a `.mtq` file. Use `mitq -` to read a program from standard input. For example, in a POSIX shell run `printf 'print 6 * 7\n' | mitq -`. Save a file when your program needs interactive input.

### How to find an error

If the program reports `Строка 2. Деление на ноль`, check the denominator on the second line. To avoid the error, check it before division.

```mitq
count = 0
if count != 0 {
    print 100 / count
} else {
    print "No data"
}
```

| Diagnostic | What to check |
|---|---|
| `Индекс вне границ массива` | Check the index and length with `len` |
| `Индекс вне массива` | Check that the index is between zero and `len(items) - 1` |
| `Ключ не найден в словаре` | Use `has` or provide a fallback with `getOr` |
| `Ключ словаря должен быть строкой` | Check the type of the expression in brackets. For a string key use `d["1"]` |
| `Неверное число аргументов` | Check the function signature and compare the call with the parameters |
| `Некорректное число` | Check the input before `num` and pass a complete numeric string with a decimal point |
| `Некорректный UTF-8` | Check the text encoding or use `byteLen` for raw byte counts |
| `Неизвестная переменная` | Check the spelling of the name and assign a value before reading |
| `Ожидалось число` | For arithmetic use numbers without quotes |
| `Условие должно давать true или false` | Write a boolean comparison. Replace `if count` with `if count != 0` |
| `Ожидалось "}"` | Close the block of the condition, loop or function |
| `break вне цикла, continue вне цикла` | Move the command inside `while`, `for` or `repeat` |
| `Шаг range не может быть нулевым` | Choose a positive or negative step |
| `Слишком глубокая вложенность` | Simplify the expression or block. Nesting is limited to 256 levels |

MITQ parses the program before it executes. Syntax is checked before the whole program runs. Errors go to standard error and normally return exit code 1. Runtime failures leave earlier output visible. Current diagnostic messages are mostly in Russian.

## Packages and editor support

Run `mitq install examples/packages/geometry.mtq` and then use `import geometry` followed by `print geometry.distanceSquared(3, 4)`. A module beside the script takes precedence over an installed module. See [packages and desktop apps](packages.md), [the JavaScript bridge](bridge.md) and [native builds](build.md).

### Packages and windows

Install the library with `mitq install webview` and connect it through `import webview`. A `.mtq` file beside the script is connected in the same way without installation: `import sum` and the call `sum.sum(1, 2)`. See the [detailed guide with examples](packages.md).

Run `mitq examples/estimate/main.mtq` from the project root. In the example an HTML form calls a MITQ function, and an event updates the calculation history. [How to link JavaScript and MITQ](bridge.md).

To give the application to a user without installing MITQ, run `mitq build examples/estimate/main.mtq -o Estimate`. [Single-file build](build.md).
