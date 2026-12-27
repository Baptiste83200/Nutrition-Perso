import AppIntents
import SwiftUI

/// La liste affichée sur l'écran verrouillé.
struct BulleVue: View {
    let etat: BulleAttributes.ContentState
    var expiree = false

    // 4 lignes x 31 + pied 14 + marges 16 = 154 points (maximum d'Apple : 160).
    private let lignesMax = 4
    private var deuxColonnes: Bool { etat.visibles.count > lignesMax }
    /// Avec peu de tâches, les lignes sont plus hautes, donc plus faciles à toucher.
    private var hauteurLigne: CGFloat { etat.visibles.count <= 3 ? 40 : 31 }

    private var pied: String? {
        if expiree { return "Bulle expirée : ouvre l'app pour la raviver" }
        if etat.masquees > 0 {
            return "+ \(etat.masquees) autre\(etat.masquees > 1 ? "s" : "") dans l'app"
        }
        return nil
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                colonne(etat.visibles.prefix(lignesMax))
                if deuxColonnes { colonne(etat.visibles.dropFirst(lignesMax)) }
            }
            if let pied {
                Text(pied)
                    .font(.system(size: 11, weight: .medium))
                    .frame(height: 14)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .foregroundStyle(.white)
        // Sans fond, c'est l'ombre qui garde le texte lisible sur une photo claire.
        .shadow(color: .black.opacity(0.7), radius: 2, y: 1)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    private func colonne(_ taches: ArraySlice<Tache>) -> some View {
        VStack(spacing: 0) {
            ForEach(taches) { LigneTache(tache: $0, hauteur: hauteurLigne) }
        }
        .frame(maxWidth: .infinity, alignment: .top)
    }
}

/// Une tâche : toute la ligne est un bouton.
struct LigneTache: View {
    let tache: Tache
    let hauteur: CGFloat

    var body: some View {
        Button(intent: ValiderTacheIntent(id: tache.id)) {
            HStack(spacing: 8) {
                Image(systemName: "circle")
                    .font(.system(size: 19, weight: .medium))
                Text(tache.titre)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .frame(height: hauteur)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Valider : \(tache.titre)")
    }
}
