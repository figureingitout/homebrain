import AppIntents
internal import ExpoAppIntents
import Foundation

/// A saved assistant. The app publishes the list with setEntityCatalogAsync('assistant', …).
struct AssistantEntity: AppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Assistant"
  static let defaultQuery = AssistantQuery()

  var id: String
  var name: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)")
  }

  init(record: AppIntentEntityRecord) {
    self.id = record.id
    self.name = record.title
  }
}

struct AssistantQuery: EntityStringQuery {
  func entities(for identifiers: [String]) async throws -> [AssistantEntity] {
    return try await AppIntentEntityStore.shared.entities(ofKind: "assistant", matching: identifiers)
      .map(AssistantEntity.init(record:))
  }

  func suggestedEntities() async throws -> [AssistantEntity] {
    return try await AppIntentEntityStore.shared.entities(ofKind: "assistant")
      .map(AssistantEntity.init(record:))
  }

  func entities(matching string: String) async throws -> [AssistantEntity] {
    return try await suggestedEntities().filter { $0.name.localizedStandardContains(string) }
  }
}
