# vitest-cinnamon

Projet TypeScript pour tester des extensions dans une session Cinnamon imbriquée
depuis Vitest. Le dépôt contient pour le moment le cadrage du projet.
Aucun pilote ni test exécutable n’est encore fourni.

## Architecture envisagée

- Vitest exécute les scénarios et les assertions sous Node.js.
- Une fixture démarre une session Cinnamon isolée avec son propre bus D-Bus
  et un profil temporaire. Elle arrête la session à la fin de la suite.
- Un module CJS réservé aux tests expose sur ce bus les opérations nécessaires
  pour observer les fenêtres et piloter les entrées dans la session imbriquée.

## Premier scénario avec Window Memory

1. Ouvrir une fenêtre GTK dans la session de test.
2. La déplacer par sa barre de titre avec un pointeur virtuel Clutter.
3. Vérifier que Muffin émet réellement le signal de fin de déplacement.
4. Fermer puis rouvrir la fenêtre et vérifier sa position et sa taille.
5. Rejouer le scénario sous Wayland et XWayland.

La première expérimentation doit valider les entrées virtuelles dans Muffin.
Le banc de test existant reste dans Window Memory pendant cette étape.

## Références

- [Tests de gestion des fenêtres de ddterm](https://github.com/ddterm/gnome-shell-extension-ddterm/blob/master/tests/test_wm.py)
- [Tests du compositeur Muffin](https://github.com/linuxmint/muffin/tree/master/src/tests)
