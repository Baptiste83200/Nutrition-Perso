import ActivityKit
import Foundation

/// Une tâche, telle qu'elle est enregistrée sur l'iPhone.
struct Tache: Codable, Hashable, Identifiable {
    var id = UUID()
    var titre: String

    /// Nettoie le texte saisi. Renvoie nil s'il est vide : dans ce cas, rien n'est ajouté.
    static func titrePropre(_ texte: String?) -> String? {
        let propre = (texte ?? "")
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
            .joined(separator: " ")
        return propre.isEmpty ? nil : propre
    }
}

/// Ce que la bulle (Live Activity) reçoit.
struct BulleAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// Seulement les premières tâches : Apple limite ces données à 4 Ko.
        var visibles: [Tache]
        var total: Int

        /// Une bulle ne peut pas dépasser 160 points de haut :
        /// 4 lignes sur 2 colonnes, soit 8 tâches au maximum.
        static let maximum = 8

        init(taches: [Tache]) {
            visibles = taches.prefix(Self.maximum).map {
                Tache(id: $0.id, titre: Self.raccourci($0.titre))
            }
            total = taches.count
        }

        var masquees: Int { total - visibles.count }

        /// Limite chaque titre à 160 octets (un emoji peut en prendre plus de 20).
        private static func raccourci(_ titre: String) -> String {
            var resultat = ""
            for caractere in titre {
                if resultat.utf8.count + caractere.utf8.count > 160 { return resultat + "…" }
                resultat.append(caractere)
            }
            return resultat
        }
    }

    /// Heure de création de la bulle, pour savoir quand la renouveler.
    var debut: Date
}
