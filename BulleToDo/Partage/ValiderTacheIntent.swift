import AppIntents
import Foundation

/// Lancé par les boutons de la bulle. LiveActivityIntent = exécuté par l'app, sans l'ouvrir.
/// Ce fichier appartient aux deux cibles, car la bulle doit connaître l'action de ses boutons.
struct ValiderTacheIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Valider une tâche"
    static let isDiscoverable = false

    @Parameter(title: "Identifiant")
    var identifiant: String

    init() {}

    init(id: UUID) {
        identifiant = id.uuidString
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        if let id = UUID(uuidString: identifiant) {
            ListeTaches.partagee.valider(id)
        }
        try await Bulle.synchroniser()
        return .result()
    }
}
