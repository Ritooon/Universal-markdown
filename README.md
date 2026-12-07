# Universal Markdown

Un lecteur Markdown de bureau pour macOS, Windows et Linux : ouvrez un dossier, cliquez sur un fichier `.md`, lisez-le rendu immédiatement. Sans compte, sans synchro, directement sur vos fichiers. Le rendu se met à jour en direct quand un autre programme (un éditeur, un outil d'IA…) modifie le fichier.

*A desktop Markdown reader for macOS, Windows and Linux. Open a folder, click a file, read it rendered, with live reload.*

## Fonctions (v0.1)

- Arborescence du dossier ouvert (fichiers `.md`, `.markdown`, `.mdx`), filtre par nom, navigation au clavier.
- Rendu CommonMark + GFM : tableaux, listes de tâches, barré, autoliens, notes de bas de page, front matter YAML en encadré.
- Images locales relatives, liens vers d'autres fichiers Markdown ouverts dans l'app, liens web ouverts dans le navigateur.
- Table des matières, thème GitHub clair et sombre (suit le système).
- Rafraîchissement en direct sans perdre la position de lecture, option « suivre la fin ».
- HTML assaini, images distantes bloquées par défaut, accès disque limité aux dossiers ouverts, aucun appel réseau.

## Raccourcis

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Ouvrir un dossier | `⌘O` | `Ctrl+O` |
| Ouvrir un fichier | `⇧⌘O` | `Ctrl+Shift+O` |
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
```

Organisation : `src/` contient l'interface (TypeScript, markdown-it, DOMPurify) et `src-tauri/` le cœur Rust (accès aux fichiers, surveillance du disque, réglages). L'interface n'accède jamais au disque directement : elle passe par des commandes Rust limitées aux dossiers ouverts par l'utilisateur.

## Licence

[MIT](LICENSE)
