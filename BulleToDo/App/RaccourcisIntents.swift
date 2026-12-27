import AppIntents

/// L'action « Ajouter une tâche » de l'app Raccourcis.
struct AjouterTacheIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Ajouter une tâche"
    static let description = IntentDescription("Ajoute une tâche à la bulle. Un texte vide est ignoré.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    // Facultatif exprès : si le texte est vide, iOS ne repose pas la question.
    @Parameter(title: "Tâche")
    var texte: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Ajouter \(\.$texte) à la bulle")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        if ListeTaches.partagee.ajouter(texte) {
            try await Bulle.synchroniser()
        }
        return .result()
    }
}

/// À lancer par une automatisation, pour repartir pour 8 heures.
struct RaviverBulleIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Raviver la bulle"
    static let description = IntentDescription("Remplace la bulle par une neuve, pour 8 heures de plus.")
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @MainActor
    func perform() async throws -> some IntentResult {
        ListeTaches.partagee.recharger()
        try await Bulle.synchroniser(forcer: true)
        return .result()
    }
}
