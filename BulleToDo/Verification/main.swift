// Vérifications lancées par GitHub dans un simulateur iPhone. Ne fait pas partie de l'app.
import SwiftUI

var echecs = 0
func verifier(_ ok: Bool, _ nom: String) {
    print(ok ? "OK    \(nom)" : "::error::ECHEC \(nom)")
    if !ok { echecs += 1 }
}

@MainActor func lancer() {
    let suite = "verif.bulle"
    let stockage = UserDefaults(suiteName: suite)!
    stockage.removePersistentDomain(forName: suite)
    let liste = ListeTaches(stockage: stockage)
    verifier(!liste.ajouter("") && !liste.ajouter(nil) && !liste.ajouter(" \n ") && liste.taches.isEmpty,
             "texte vide ignoré")
    liste.ajouter("  Acheter\n du pain "); liste.ajouter("Appeler le garage")
    verifier(liste.taches.map(\.titre) == ["Acheter du pain", "Appeler le garage"], "ajout et nettoyage")
    verifier(ListeTaches(stockage: stockage).taches == liste.taches, "relecture depuis le stockage")
    liste.valider(liste.taches[0].id)
    verifier(liste.taches.map(\.titre) == ["Appeler le garage"], "validation")

    for base in [String(repeating: "👨‍👩‍👧‍👦", count: 200), String(repeating: "\"\\é", count: 300)] {
        let etat = BulleAttributes.ContentState(taches: (0..<50).map { _ in Tache(titre: base) })
        let octets = try! JSONEncoder().encode(etat).count
        verifier(octets < 3900, "données sous 4 Ko (\(octets) octets)")
    }

    let titres = ["Acheter du pain", "Appeler le garage", "Arroser les plantes", "Payer la facture d'électricité",
                  "Rendre les livres à la bibliothèque", "Envoyer le colis", "Prendre rendez-vous", "Sortir la poubelle"]
    var images: [Image] = []
    for n in 1...12 {
        for expiree in [false, true] {
            let etat = BulleAttributes.ContentState(taches: (0..<n).map { Tache(titre: titres[$0 % 8]) })
            let vue = BulleVue(etat: etat, expiree: expiree).frame(width: 360)
            for taille in [DynamicTypeSize.large, .accessibility5] {
                let rendu = ImageRenderer(content: vue.environment(\.dynamicTypeSize, taille))
                rendu.scale = 2
                guard let image = rendu.uiImage else { verifier(false, "rendu \(n)"); continue }
                verifier(image.size.height <= 160, "\(n) tâches, \(taille), hauteur \(image.size.height)")
                if taille == .large, !expiree, [1, 3, 4, 7, 12].contains(n) { images.append(Image(uiImage: image)) }
            }
        }
    }
    let planche = VStack(spacing: 16) { ForEach(images.indices, id: \.self) { images[$0] } }
        .padding(20)
        .background(LinearGradient(colors: [.orange, .pink, .indigo], startPoint: .top, endPoint: .bottom))
    let rendu = ImageRenderer(content: planche)
    rendu.scale = 2
    try! rendu.uiImage!.pngData()!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
}

MainActor.assumeIsolated { lancer() }
exit(echecs == 0 ? 0 : 1)
