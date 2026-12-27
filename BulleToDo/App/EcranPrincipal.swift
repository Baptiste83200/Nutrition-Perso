import SwiftUI

struct EcranPrincipal: View {
    @ObservedObject private var liste = ListeTaches.partagee
    @Environment(\.scenePhase) private var phase
    @State private var saisie = ""
    @State private var erreur: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        TextField("Nouvelle tâche ?", text: $saisie)
                            .onSubmit(ajouter)
                        Button("Ajouter", systemImage: "plus.circle.fill", action: ajouter)
                            .labelStyle(.iconOnly)
                            .disabled(Tache.titrePropre(saisie) == nil)
                    }
                }

                if let erreur {
                    Section { Label(erreur, systemImage: "exclamationmark.triangle") }
                }

                Section("À faire") {
                    if liste.taches.isEmpty {
                        Text("Aucune tâche : la bulle est masquée.")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(liste.taches) { tache in
                        Button {
                            liste.valider(tache.id)
                            synchroniser()
                        } label: {
                            Label(tache.titre, systemImage: "circle")
                        }
                        .tint(.primary)
                        .accessibilityHint("Valide la tâche")
                    }
                }

                Section {
                    Button("Raviver la bulle", systemImage: "arrow.clockwise") {
                        synchroniser(forcer: true)
                    }
                    .disabled(liste.taches.isEmpty)
                } footer: {
                    Text("iOS arrête la bulle après 8 heures. Chaque ajout ou validation la prolonge ; "
                        + "l'automatisation « Raviver la bulle » s'occupe du reste.")
                }
            }
            .navigationTitle("Bulle To Do")
        }
        .onChange(of: phase, initial: true) { _, nouvelle in
            guard nouvelle == .active else { return }
            liste.recharger()
            synchroniser()
        }
    }

    private func ajouter() {
        guard liste.ajouter(saisie) else { return }
        saisie = ""
        synchroniser()
    }

    private func synchroniser(forcer: Bool = false) {
        Task {
            do {
                try await Bulle.synchroniser(forcer: forcer)
                erreur = nil
            } catch {
                self.erreur = error.localizedDescription
            }
        }
    }
}
