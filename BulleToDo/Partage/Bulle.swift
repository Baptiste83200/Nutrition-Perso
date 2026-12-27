import ActivityKit
import Foundation

enum ErreurBulle: LocalizedError {
    case desactivee

    var errorDescription: String? {
        "Tes tâches sont enregistrées, mais la bulle est désactivée. "
            + "Active-la dans Réglages > Apps > Bulle To Do > Activités en direct."
    }
}

/// Affiche, met à jour, renouvelle ou retire la bulle de l'écran verrouillé.
@MainActor
enum Bulle {
    /// iOS arrête une Live Activity au bout de 8 heures.
    static let dureeMax: TimeInterval = 8 * 3600
    /// À chaque ajout ou validation, une bulle de plus d'une heure est remplacée
    /// par une neuve : le compteur de 8 heures repart de zéro.
    static let ageRenouvellement: TimeInterval = 3600

    private static var derniere: Task<Void, Error>?

    /// Les demandes passent l'une après l'autre : deux touchers rapides ne se gênent pas.
    static func synchroniser(forcer: Bool = false) async throws {
        let precedente = derniere
        let tache = Task {
            _ = await precedente?.result
            try await appliquer(forcer: forcer)
        }
        derniere = tache
        try await tache.value
    }

    private static func appliquer(forcer: Bool) async throws {
        let taches = ListeTaches.partagee.taches

        // Plus aucune tâche : la bulle disparaît complètement.
        guard !taches.isEmpty else {
            await retirer(sauf: nil)
            return
        }

        let etat = BulleAttributes.ContentState(taches: taches)
        let enCours = Activity<BulleAttributes>.activities
            .filter { $0.activityState == .active || $0.activityState == .stale }
            .max { $0.attributes.debut < $1.attributes.debut }

        // Bulle récente : une simple mise à jour suffit.
        if let enCours, !forcer,
           Date().timeIntervalSince(enCours.attributes.debut) < ageRenouvellement {
            await mettreAJour(enCours, etat)
            await retirer(sauf: enCours.id)
            return
        }

        // Sinon, on crée une bulle neuve, puis on retire l'ancienne.
        do {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                throw ErreurBulle.desactivee
            }
            let debut = Date()
            let nouvelle = try Activity.request(
                attributes: BulleAttributes(debut: debut),
                content: ActivityContent(state: etat, staleDate: debut + dureeMax),
                pushType: nil
            )
            await retirer(sauf: nouvelle.id)
        } catch {
            // Renouvellement refusé : on garde l'ancienne bulle, mais à jour.
            guard let enCours else { throw error }
            await mettreAJour(enCours, etat)
        }
    }

    private static func mettreAJour(
        _ activite: Activity<BulleAttributes>, _ etat: BulleAttributes.ContentState
    ) async {
        await activite.update(
            ActivityContent(state: etat, staleDate: activite.attributes.debut + dureeMax)
        )
    }

    private static func retirer(sauf id: String?) async {
        for activite in Activity<BulleAttributes>.activities where activite.id != id {
            await activite.end(nil, dismissalPolicy: .immediate)
        }
    }
}
