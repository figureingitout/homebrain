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
