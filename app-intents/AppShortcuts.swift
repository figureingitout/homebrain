import AppIntents

/// What Siri, the Shortcuts app and the Action button offer. Every phrase must contain the app's name.
struct AppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: AskIntent(),
      phrases: [
        "Ask \(.applicationName)",
        "Ask \(.applicationName) a question",
        "Start a chat in \(.applicationName)",
      ],
      shortTitle: "Ask",
      systemImageName: "bubble.left.fill"
    )
    AppShortcut(
      intent: TalkIntent(),
      phrases: [
        "Talk to \(.applicationName)",
        "Start talking to \(.applicationName)",
      ],
      shortTitle: "Talk",
      systemImageName: "waveform"
    )
    AppShortcut(
      intent: AskAssistantIntent(),
      phrases: [
        "Open an assistant in \(.applicationName)",
        "Ask \(\.$assistant) in \(.applicationName)",
      ],
      shortTitle: "Ask an assistant",
      systemImageName: "person.crop.circle"
    )
  }
}
