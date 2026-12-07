# Universal Markdown

Un lecteur Markdown de bureau pour macOS, Windows et Linux : ouvrez un dossier, cliquez sur un fichier `.md`, lisez-le rendu immédiatement. Sans compte, sans synchro, directement sur vos fichiers. Le rendu se met à jour en direct quand un autre programme (un éditeur, un outil d'IA…) modifie le fichier.

*A desktop Markdown reader for macOS, Windows and Linux. Open a folder, click a file, read it rendered, with live reload.*

**Site web : [universal-markdown.ritooon.xyz](https://universal-markdown.ritooon.xyz)** · [Télécharger](https://universal-markdown.ritooon.xyz/#telecharger)

## Fonctions

- Arborescence du dossier ouvert (fichiers `.md`, `.markdown`, `.mdx`), filtre par nom, navigation au clavier.
- Rendu CommonMark + GFM : tableaux, listes de tâches, barré, autoliens, notes de bas de page, front matter YAML en encadré.
- Images locales relatives, liens vers d'autres fichiers Markdown ouverts dans l'app, liens web ouverts dans le navigateur.
- Table des matières ; quatre thèmes de lecture (GitHub, Sépia, Minimal, Éditorial), chacun en clair et sombre (suit le système) ; police du texte et du code réglables.
- Coloration syntaxique des blocs de code (Shiki) avec bouton « copier », diagrammes Mermaid (code source et erreur affichés si le diagramme est invalide), formules KaTeX `$…$`, `$$…$$` et blocs ```` ```math ````.
- Rafraîchissement en direct sans perdre la position de lecture, option « suivre la fin ».
- Édition rapide : vue source (CodeMirror) ou côte à côte avec l'aperçu, enregistrement atomique qui garde l'encodage et les fins de ligne, alerte avant de perdre des modifications, choix « recharger » ou « garder ma version » si le fichier change sur le disque.
- Favoris (étoile, `Ctrl/⌘+D`) et dossiers épinglés en tête de barre latérale, grisés si le fichier a disparu ; stockés dans les réglages de l'app, jamais dans vos dossiers.
- Bouton « nouveau fichier » en haut de la barre latérale (`Ctrl/⌘+Alt+N`) : crée dans le dossier sélectionné, ou dans celui du fichier sélectionné.
- Clic droit dans l'arborescence : nouveau fichier ou dossier, renommer, mettre à la corbeille, afficher dans le gestionnaire de fichiers, ouvrir dans l'éditeur par défaut, copier le chemin.
- Barre de mise en forme dans l'éditeur : titres, gras, italique, barré, code, lien, image, listes (puces, numérotée, tâches), citation, bloc de code, tableau, séparateur. Un second clic retire la mise en forme.
- Recherche dans le document, en aperçu comme en source (sans tenir compte des accents en aperçu).
- HTML assaini, images distantes bloquées par défaut, accès disque limité aux dossiers ouverts, aucun appel réseau.

## Installation

Téléchargez l'installeur de votre système dans les [Releases](https://github.com/Ritooon/Universal-markdown/releases) :

| Système | Fichier |
| --- | --- |
| macOS (Apple Silicon et Intel) | `.dmg` |
| Windows 10/11 | `.msi` ou `-setup.exe` |
| Linux | `.AppImage` (toutes distributions), `.deb` (Debian, Ubuntu), `.rpm` (Fedora) |

Les installeurs ne sont pas encore signés :
- **macOS** : au premier lancement, clic droit sur l'app puis « Ouvrir », ou Réglages Système › Confidentialité et sécurité › « Ouvrir quand même ». Si macOS dit que l'app est « endommagée », lancez `xattr -dr com.apple.quarantine "/Applications/Universal Markdown.app"`.
- **Windows** : SmartScreen affiche « Windows a protégé votre ordinateur » : « Informations complémentaires » puis « Exécuter quand même ».
- **Linux** : `chmod +x Universal*.AppImage` puis lancez-le, ou `sudo apt install ./universal-markdown_*.deb`.

## Raccourcis

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Ouvrir un dossier | `⌘O` | `Ctrl+O` |
| Ouvrir un fichier | `⇧⌘O` | `Ctrl+Shift+O` |
| Basculer aperçu / source | `⌘U` | `Ctrl+U` |
| Côte à côte | `⌥⌘U` | `Ctrl+Alt+U` |
| Gras / italique / lien (éditeur) | `⌘B` `⌘I` `⌘K` | `Ctrl+B` `Ctrl+I` `Ctrl+K` |
| Rechercher | `⌘F` | `Ctrl+F` |
| Enregistrer | `⌘S` | `Ctrl+S` |
| Nouveau fichier dans le dossier sélectionné | `⌥⌘N` | `Ctrl+Alt+N` |
| Ajouter / retirer des favoris | `⌘D` | `Ctrl+D` |
| Masquer la barre latérale | `⌘\` | `Ctrl+\` |
| Taille du texte | `⌘+` `⌘-` `⌘0` | `Ctrl++` `Ctrl+-` `Ctrl+0` |
| Fichier précédent / suivant | `⌘[` `⌘]` | `Ctrl+[` `Ctrl+]` |
| Réglages | `⌘,` | `Ctrl+,` |

## Développement

Prérequis : Node.js 22, Rust stable et les [dépendances système de Tauri 2](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev      # lance l'app en mode développement
npm test               # tests du rendu Markdown
cargo test --manifest-path src-tauri/Cargo.toml   # tests Rust
npm run tauri build    # installeurs pour l'OS courant
# Publier une version : poussez un tag vX.Y.Z, le workflow Release crée la release GitHub avec les installeurs des trois OS.
```

Organisation : `src/` contient l'interface (TypeScript, markdown-it, DOMPurify, CodeMirror, Shiki, Mermaid, KaTeX) et `src-tauri/` le cœur Rust (accès aux fichiers, surveillance du disque, réglages). L'interface n'accède jamais au disque directement : elle passe par des commandes Rust limitées aux dossiers ouverts par l'utilisateur.

## Licence

[MIT](LICENSE)
