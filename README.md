# HomeBrain

An iPhone app for chatting with your own [Ollama](https://ollama.com) models, running on your own PC.

- Streams formatted answers, folds away the model's thinking, sends photos, and keeps searchable chats on the phone.
- Takes questions by voice and reads answers aloud.
- Shows whether the PC is reachable: the house on the start screen has its lights on when it answers.
- Reaches the PC over [Tailscale](https://tailscale.com), so Ollama is never open to the public internet.
- Reads PDFs, Word, Excel, PowerPoint and text files on the phone. Long ones are narrowed to the parts that fit the question (`src/filecontext.js`).
- Takes pages, photos, text and files from other apps' share sheets, and questions from Siri, Shortcuts and the Action button (`app-intents/`).
- Saved assistants, projects, and an optional Face ID lock.

In the app, open Settings and enter the PC's Tailscale address, such as `http://100.x.y.z:11434`.

## Test

`npm test` checks the logic that doesn't need a phone.

## Build

The **Build HomeBrain** workflow (Actions tab) compiles the app and can send it to TestFlight. Uploading needs four repository secrets: `ASC_KEY_P8`, `ASC_KEY_ID`, `ASC_ISSUER_ID` and `APPLE_TEAM_ID`.

## PC helper

`helper/` is a small program for the Windows PC. It lets the app back up chats and do things on the PC, such as finding a file or opening an app. It needs [Node.js](https://nodejs.org) 22.7 or later and has no other dependencies.

Double-click `helper/Set up HomeBrain helper.cmd`, then type the code it shows into the app (Settings > PC control). To use it, tap + in a chat and choose **Do it on my PC**.

- It listens only on the PC's Tailscale address, and answers only the one phone that was paired.
- Lookups run at once. Anything that changes the PC is described on the phone and waits for a tap. A request runs out after five minutes and works once.
- It works only in Desktop, Documents, Downloads, Pictures, Music and Videos. It never opens programs or scripts from disk, never replaces a file, and deletes only to the Recycle Bin.
- Files go both ways: the model can offer a file, and the phone fetches it when you tap Save. What you send from the phone lands in `Downloads\From my phone`.
- It can watch for finished downloads, a nearly full drive or a changed web page, and send an alert. Alerts never name the file or page.
- Text from web pages, shared items or files is never part of a turn that can act on the PC.
- Turn PC control off from the app, or from the Start menu. When it's off at the PC, only the PC can turn it back on.
- Everything it did is in `%LOCALAPPDATA%\HomeBrain\data\log.jsonl`.

To remove it, run `powershell -ExecutionPolicy Bypass -File helper\install.ps1 -Remove`.

Tests: `node --test test/*.test.js`. To see which of your models choose the right tools: `node helper/check-models.js`.
