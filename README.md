# HomeBrain

An iPhone app for chatting with your own [Ollama](https://ollama.com) models, running on your own PC.

- Streams answers, sends photos, and keeps chats on the phone.
- Reaches the PC over [Tailscale](https://tailscale.com), so Ollama is never open to the public internet.

In the app, open Settings and enter the PC's Tailscale address, such as `http://100.x.y.z:11434`.

## Build

The **Build HomeBrain** workflow (Actions tab) compiles the app and can send it to TestFlight. Uploading needs four repository secrets: `ASC_KEY_P8`, `ASC_KEY_ID`, `ASC_ISSUER_ID` and `APPLE_TEAM_ID`.
