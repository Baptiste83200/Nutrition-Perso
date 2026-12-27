# Bulle To Do

Une to do list sur l'écran verrouillé de l'iPhone. Sans pub, sans serveur, sans bibliothèque externe.
Il faut un iPhone sous iOS 17 ou plus récent, et un Mac avec Xcode 16 ou plus récent.

## 1. Installer l'app

1. Sur le Mac, installe **Xcode** (App Store) et ouvre-le une fois. S'il propose de télécharger la plateforme **iOS**, accepte.
2. Télécharge le projet : sur GitHub, choisis la branche, puis **Code > Download ZIP**. Ouvre le ZIP, puis `BulleToDo/BulleToDo.xcodeproj`.
3. Dans Xcode : **Settings > Accounts** (ou *Apple Accounts*) **> +**, connecte ton compte Apple. Le compte gratuit suffit.
4. Dans la colonne de gauche, clique sur l'icône bleue **BulleToDo**, puis sur l'onglet **Signing & Capabilities**.
   Choisis ton équipe (*Personal Team*) dans **Team** pour **BulleToDo**, puis pour **BulleWidget**. Il faut faire les deux.
5. Branche l'iPhone, déverrouille-le et touche **Se fier**. Choisis-le en haut de la fenêtre Xcode.
6. Active le mode développeur : iPhone, **Réglages > Confidentialité et sécurité > Mode développeur**. L'iPhone redémarre.
   (L'option n'apparaît qu'après avoir branché l'iPhone à Xcode.)
7. Appuie sur **▶** dans Xcode.
8. Si l'iPhone affiche « Développeur non approuvé » : **Réglages > Général > VPN et gestion de l'appareil**, touche ton compte, puis **Faire confiance**. Relance avec ▶.
9. Dans l'app, ajoute une tâche et verrouille l'iPhone : la bulle est là. Si iOS demande d'autoriser les activités en direct, accepte.

**Compte gratuit : l'app expire au bout de 7 jours.** Rebranche l'iPhone et appuie sur ▶ ; tes tâches sont conservées si tu ne supprimes pas l'app. Seul le compte développeur payant porte ce délai à un an.

## 2. Créer le raccourci

1. App **Raccourcis** > **+**.
2. Ajoute l'action **Demander une entrée** : type **Texte**, question `Nouvelle tâche ?`.
3. Ajoute l'action **Ajouter une tâche** (Bulle To Do). Touche le champ **Tâche** et choisis la variable **Entrée fournie** (le résultat de l'action précédente). Sans cela, rien ne s'ajoutera.
4. Nomme-le `Nouvelle tâche` et teste-le avec ▶.
5. **Réglages > Accessibilité > Toucher > Toucher le dos de l'appareil > Toucher 2 fois** > `Nouvelle tâche`.

## 3. Garder la bulle toute la journée

iOS arrête une Live Activity après 8 heures. Crée quatre automatisations, à **0 h, 7 h, 14 h et 21 h** :

1. **Raccourcis > Automatisation > + > Heure de la journée**.
2. Choisis l'heure, **Tous les jours**, **Exécuter immédiatement**. Désactive la notification si l'option apparaît.
3. Choisis l'action **Raviver la bulle** (Bulle To Do).

Sans tâche, l'automatisation ne fait rien.

## En cas de problème

| Problème | Solution |
|---|---|
| « Bundle identifier is not available » ou erreur d'App Group | Change la fin de `BULLE_ID` dans `Config/Reglages.xcconfig`, puis relance |
| La bulle n'apparaît pas | Réglages > Apps > Bulle To Do > active **Activités en direct** |
| L'action est absente de Raccourcis | Ouvre l'app une fois, puis ferme et rouvre Raccourcis |
| Le texte est peu lisible | Dans `Widget/BulleWidget.swift`, remplace `.clear` par `Color.black.opacity(0.25)` |

## Organisation du code

- `App/` : l'écran de l'app et les actions Raccourcis.
- `Widget/` : l'apparence de la bulle.
- `Partage/` : le code commun (tâches, stockage, cycle de vie de la bulle, bouton de validation).
- `Config/` : identifiant, App Group, autorisations.
- `Verification/` : tests lancés par GitHub, absents de l'app.
