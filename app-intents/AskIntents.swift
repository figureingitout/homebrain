import AppIntents
internal import ExpoAppIntents

struct AskIntent: AppIntent {
  static let title: LocalizedStringResource = "Ask HomeBrain"
  static let description = IntentDescription("Opens a new chat and sends your question to your PC.")
  static let openAppWhenRun: Bool = true

  @Parameter(title: "Question", requestValueDialog: "What do you want to ask?")
  var question: String

  static var parameterSummary: some ParameterSummary {
    Summary("Ask \(\.$question)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    await AppIntentDispatcher.shared.dispatch(name: "ask", params: ["question": .string(question)])
    return .result()
  }
}

struct TalkIntent: AppIntent {
  static let title: LocalizedStringResource = "Talk to HomeBrain"
  static let description = IntentDescription("Opens a new chat that is already listening.")
  static let openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    await AppIntentDispatcher.shared.dispatch(name: "talk", params: [:])
    return .result()
  }
}

struct AskAssistantIntent: AppIntent {
  static let title: LocalizedStringResource = "Ask an assistant"
  static let description = IntentDescription("Asks one of the assistants you saved in HomeBrain.")
  static let openAppWhenRun: Bool = true

  @Parameter(title: "Assistant", requestValueDialog: "Which assistant?")
  var assistant: AssistantEntity

  @Parameter(title: "Question", requestValueDialog: "What do you want to ask?")
  var question: String

  static var parameterSummary: some ParameterSummary {
    Summary("Ask \(\.$assistant) \(\.$question)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    await AppIntentDispatcher.shared.dispatch(
      name: "ask",
      params: ["question": .string(question), "assistantId": .string(assistant.id)]
    )
    return .result()
  }
}
