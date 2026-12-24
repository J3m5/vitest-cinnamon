# vitest-cinnamon

Pilote expérimental pour exécuter un scénario dans un bureau Cinnamon Wayland
imbriqué depuis Vitest. Le projet reste privé et local. La version 0.1.0 lance
un bureau par scénario. Elle ne fournit pas encore de fournisseur Vitest Browser
ni de session partagée entre tests.

## Essai autonome

Avec Node 26, Python système, PyGObject, Xvfb, xauth, dbus-run-session,
Cinnamon et XWayland installés, lancer `node examples/smoke.mjs` depuis ce dossier.

Le module `src/session.ts` exporte `runCinnamon(path)`. Le chemin est relatif
au répertoire de travail. Le scénario Python expose `run(query, bus)` et renvoie
un résultat sérialisable en JSON. Le test TypeScript vérifie ce résultat.

```ts
import { expect, test } from "vitest"
import { runCinnamon } from "./src/session.ts"

test("Wayland", async () => {
  expect(await runCinnamon("examples/smoke.py")).toMatchObject({
    wayland: true,
    privateBus: true,
  })
}, 65000)
```

Le pilote utilise un HOME et des paramètres temporaires, un écran Xvfb et un
bus D-Bus privé pour la session et les services système simulés. Il vérifie
l’environnement avant de charger le scénario. La fonction `query` utilise
Cinnamon.Eval dans ce bureau. Lancer uniquement du code de confiance, car les
processus conservent les droits du compte local. Le pilote termine le groupe de
processus à la fin du scénario.

## Premier usage

Le projet voisin `cinnamon-locked-power` conserve une copie des deux fichiers
dans `vendor/vitest-cinnamon` pour permettre un test hors ligne sur un clone
autonome. Son scénario ajoute un clavier Clutter et un service logind simulé.

## Scénario envisagé pour Window Memory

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
