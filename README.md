# Notes

A small notes app for the Windows desktop, in the spirit of Apple Notes. It can stay on top of other windows, resizes from a three-pane layout down to a phone-style list, and opens any note as a sticky.

![Notes in dark mode](docs/screenshot.png)

## Download

[**Download Notes for Windows 11**](https://github.com/bhanubisen1/notes/releases/latest) (the `Notes-1.0.0.zip` file, under 1 MB)

Unzip it somewhere permanent, such as your user folder, and double-click `Notes.exe`. Nothing is installed. If Windows says it protected your PC, choose More info, then Run anyway: it says that because the app is not signed.

## What it does

- Keep on top: a pin on every window, remembered between restarts
- Sticky notes in six paper colors, kept in sync with the main window
- Checklists, headings, lists, quotes, links and pasted pictures
- Folders, search, pinned notes and Recently Deleted (30 days)
- Saves as you type, with a daily backup of the text
- Light and dark mode, tray icon, and Win+Shift+N to show or hide it from anywhere

## Build it yourself

Needs Windows 11 with the Edge WebView2 runtime (already part of Windows 11). There is nothing else to install: it uses the C# compiler that ships with Windows.

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

This builds to `Notes` in your user folder. Use `-Out <folder>` for somewhere else. A running copy is closed first.

## Layout

| Path | What it is |
|---|---|
| `src/Notes.cs` | Windows side: windows, keep on top, tray, shortcut, saving |
| `ui/editor.js` | The text editor, with its own undo |
| `ui/app.js` | List, folders, search, menus, stickies |
| `ui/style.css` | Layout and colors |
| `lib/` | Microsoft WebView2 libraries, version 1.0.3240.44 (Microsoft's license applies) |

Notes are stored as one JSON file each in `data/notes`, next to the built app. They never leave the PC and are not part of this repository.

## Command line

`Notes.exe` takes `--new`, `--sticky`, `--quit`, `--startup` and `--data <folder>`. The last one runs a separate copy with its own notes, which is handy for testing.

## License

[MIT](LICENSE). This covers the code in this repository. The WebView2 libraries in `lib/` belong to Microsoft and are under [Microsoft's own license](lib/LICENSE-WebView2.txt).
