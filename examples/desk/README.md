# MITQ Desk

English · [Русский](README.ru.md)

A mini desktop in a single window with pixel wallpaper and a view of Ararat. All applications work locally.

## Running

A ready-made `MITQ-Desk.exe` opens with a double click on Windows x64. It needs the system Microsoft Edge WebView2 Runtime. Installing MITQ separately is not required to run the EXE.

To run the sources, open a terminal in the project root and run

```sh
mitq install webview
mitq examples/desk/main.mtq
```

To build a single EXE without a console window on Windows, use PowerShell. The script calls MITQ Native, then sets the Windows GUI application type in the EXE header. If the file already exists, specify a new name through `-OutputPath Desk2.exe`.

```powershell
.\examples\desk\build.ps1
.\MITQ-Desk.exe
```

On Linux and macOS you can build the application with the ordinary MITQ command on the corresponding system. It needs GTK 3 and WebKitGTK on Linux or WKWebView on macOS. The example is verified on Windows x64.

```sh
mitq build examples/desk/main.mtq -o MITQ-Desk
./MITQ-Desk
```

## Controls

- Open an application with one click on its shortcut or through the «Пуск» (Start) menu. Drag the window by its title bar. Double click the title bar to maximize the window or restore its previous size.
- The application button on the taskbar minimizes the active window or brings it to the front. The monitor icon on the right minimizes all windows. A second click shows them again.
- In «Задачи» (Tasks), press Enter to add an item. Click the text to mark the task as done. On hover, edit and delete buttons are visible. The list holds 80 tasks.
- In «Заметки» (Notes) you can create up to eight entries of 3800 characters each. To delete a non-empty note, click the trash bin twice.
- The calculator accepts digits, a dot or a comma and operations from the keyboard. Enter computes the result, Esc clears the input. Percent divides the current number by 100.
- «Фокус» (Focus) counts 25 minutes of work, 5 or 15 minutes of rest. A minimized timer keeps counting. Closing the timer window resets it.
- In «Рисование» (Drawing), choose a color and draw with the mouse on a 32 × 20 canvas. You can undo up to 50 actions, including clearing the canvas.
- Click the clock to open the calendar. In «Настройки» (Settings) you can change the wallpaper tint, clock visibility and notification sound.

## Data and code

Tasks, notes, the last drawing and settings are saved in the localStorage of the WebView profile. When you copy the EXE to another computer, the records stay on the original device. Clearing the profile deletes them. If storage is unavailable, the label «Без сохранения» (No saving) appears at the bottom.

[main.mtq](main.mtq) defines the list of applications, manages window state, and handles tasks, notes, arithmetic, the timer and the calendar. [desk.js](desk.js) sends actions through `mitq.call`, receives `finished` events, and handles input, drawing and saving. The interface is described in [index.html](index.html) and [style.css](style.css); pixel icons and the clock are drawn by [icons.js](icons.js).
