import ActivityKit
import SwiftUI
import WidgetKit

@main
struct BulleWidgets: WidgetBundle {
    var body: some Widget { BulleWidget() }
}

struct BulleWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: BulleAttributes.self) { contexte in
            BulleVue(etat: contexte.state, expiree: contexte.isStale)
                // Aucune couleur de fond : le maximum de transparence qu'iOS accepte.
                // Trop peu lisible ? Essaie Color.black.opacity(0.25).
                .activityBackgroundTint(.clear)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { contexte in
            // Obligatoire : affichage dans la Dynamic Island quand l'iPhone est déverrouillé.
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 0) {
                        ForEach(contexte.state.visibles.prefix(3)) {
                            LigneTache(tache: $0, hauteur: 32)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "checklist")
            } compactTrailing: {
                Text("\(contexte.state.total)")
            } minimal: {
                Text("\(contexte.state.total)")
            }
        }
    }
}
