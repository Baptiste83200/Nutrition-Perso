import Combine
import Foundation

/// La liste complète, enregistrée dans l'App Group (l'espace commun à l'app et à l'extension).
@MainActor
final class ListeTaches: ObservableObject {
    static let partagee = ListeTaches()

    @Published private(set) var taches: [Tache] = []

    private let cle = "taches"
    private let stockage: UserDefaults

    init(stockage: UserDefaults? = nil) {
        let groupe = Bundle.main.object(forInfoDictionaryKey: "AppGroupID") as? String
        self.stockage = stockage ?? groupe.flatMap { UserDefaults(suiteName: $0) } ?? .standard
        recharger()
    }

    func recharger() {
        guard let donnees = stockage.data(forKey: cle),
              let lues = try? JSONDecoder().decode([Tache].self, from: donnees) else {
            taches = []
            return
        }
        taches = lues
    }

    /// Renvoie false si le texte est vide.
    @discardableResult
    func ajouter(_ texte: String?) -> Bool {
        guard let titre = Tache.titrePropre(texte) else { return false }
        recharger()
        taches.append(Tache(titre: titre))
        enregistrer()
        return true
    }

    func valider(_ id: UUID) {
        recharger()
        taches.removeAll { $0.id == id }
        enregistrer()
    }

    private func enregistrer() {
        if let donnees = try? JSONEncoder().encode(taches) {
            stockage.set(donnees, forKey: cle)
        }
    }
}
