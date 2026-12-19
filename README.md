# demo-video-mcp

Ask your AI assistant for a demo video of your website and get a finished MP4: smooth cursor, automatic zoom on each click, motion blur and captions. Landscape, vertical and square.

> "Record a 15-second demo of localhost:3000 showing how to create an invoice. Landscape for the site and vertical for TikTok."

- **No editing.** The camera follows the action by itself.
- **No dead time.** The seconds your assistant spends thinking, and pages loading, are cut out.
- **No ffmpeg and no extra browser.** It uses the Chrome or Edge you already have.
- **Private.** Everything runs on your computer. Blur emails or balances with a CSS selector.
- **Record once, export many.** The same take becomes every format.

## Install

Needs Node 20 or newer and Google Chrome or Microsoft Edge.

Claude Code:

```sh
claude mcp add demo-video -- npx -y github:Willksoft/demo-video-mcp
```

Claude Desktop, Cursor and others:

```json
{ "mcpServers": { "demo-video": { "command": "npx", "args": ["-y", "github:Willksoft/demo-video-mcp"] } } }
```

On Windows, if the client can't find `npx`, use `"command": "cmd", "args": ["/c", "npx", "-y", "github:Willksoft/demo-video-mcp"]`.

## Tools

| Tool | What it does |
| --- | --- |
| `demo_start` | Opens a page: desktop or phone, light or dark, with things to blur |
| `demo_look` | Shows the assistant the page and what can be clicked. Never filmed |
| `demo_do` | Performs steps on camera: click, type, select, press, scroll, hover, highlight, goto, wait, wide. Each can carry a caption. `film: false` does them off camera |
| `demo_export` | Saves the MP4: format, window, background, zoom, 30 or 60 fps, captions |
| `demo_cancel` | Discards the recording |

## Good to know

- Steps are **real actions** on a real page. Use a test account for anything that sends, buys or deletes.
- To film behind a sign-in, ask for `visible: true` and a `profile` name, and sign in by hand in the window that opens. The session stays on your computer for next time. Some providers, such as Google, may refuse to sign in from an automated browser.
- Native drop-down lists are drawn by the operating system, so the video shows the field changing but not the open list.
- Videos have no sound.
- Takes and profiles are kept in `~/.demo-video-mcp`. Delete that folder whenever you like, or move it with `DEMO_VIDEO_HOME`. Set `DEMO_VIDEO_BROWSER` to use another Chromium browser.

## En español

Pídale a su asistente un video de demostración de su web y reciba el MP4 terminado: cursor suave, acercamientos automáticos en cada clic y subtítulos, en horizontal, vertical o cuadrado. Todo ocurre en su computadora, con el Chrome o Edge que ya tiene. Se instala con el mismo comando de arriba y entiende español.

## License

MIT. Made by [Willksoft](https://willksoft.dev).
