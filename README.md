# Obsidian LanguageTool Plugin

This plugin for [Obsidian.md](https://obsidian.md) integrates [LanguageTool](https://languagetool.org/) to provide advanced grammar and spellchecking.

<img src="demos/image.png" style="border:1px solid black" />

This is a fork of the original [obsidian-languagetool-plugin](https://github.com/Clemens-E/obsidian-languagetool-plugin), with the following changes:

- Support for synonyms and mother tongue
- Tooltip button for disabling rules
- Note-specific settings
- Dictionary sync for LanguageTool Premium
- Clean up the codebase, and fix multiple bugs and freezes

> [!note]
>
> If you are worried about the privacy of your notes, you should self-host LanguageTool locally on your PC or on a server.
> If you decide to self-host the service, set `Settings / LanguageTool / Endpoint` to `custom` and enter the address of your server under `Server URL`.

## Installation

1. In Obsidian, under Settings / Community plugins, turn off "Safe mode" (read the safety warning).
2. Click the Browse button for Community plugins.
3. In the top-left search field, search for "LanguageTool". Click the Install button.
4. After the installation is successful, click Enable to enable the plugin.

## Setting Up & Use Case

After installing and enabling the plugin, you can set up hotkeys (under Settings / Hotkeys), which can be found under the description "LanguageTool" through the Filter search field, to find specific hotkey functions quicker. Ensure no conflict exists with existing hotkeys and the spellcheck function within Obsidian if enabled (`Settings / Editor / Spellcheck ON/OFF`).

- **"Check Text"** checks the whole document in view if no text is selected. If you want to check only a word, sentence, or paragraph, select the text of choice and press the keyboard shortcut you have previously set. Hover over the red underlined word that LanguageTool identified as a possible spelling mistake to get corrective suggestions in a popover window, with the option to add the word to a personal dictionary.
- **"Jump to Next Suggestion"** selects the next underlined passage after the cursor.
- **"Accept Suggestion N"** apply the respective suggestion for the underlined passage at the cursor.
- **"Accept All Suggestions"** applies the first suggestion of every underlined passage in the document.
- **"Clear Suggestions"** removes all underlines from the current document, regardless of the selection.
- **"Toggle Automatic Checking"** toggles ON/OFF the automatic spellchecking function as you write or change the document's contents.
- **"Add to Dictionary"** adds the underlined word at the cursor to the spellcheck dictionary.
- **"Show Synonyms"** looks up synonyms for the selected word (see [Synonyms](#synonyms)).

Suggestions are also available in the editor's context menu, which can also be opened and navigated with the keyboard.

**LanguageTool tries to auto-detect the language used.** Selecting a specific language (under `Settings / LanguageTool / Static language`) usually is not necessary. This feature enables the user to spellcheck in different languages within the same document (e.g., a dissertation written in English with quotes in a foreign language), which is ordinarily not possible with the built-in spellcheck function of Obsidian.

**Custom Spellchecker Dictionary:** You can add words to this dictionary directly from the editor and remove them again in the Obsidian settings (`Settings / LanguageTool / Spellcheck dictionary`).
With the `premium` endpoint, you can also sync it with your LanguageTool account (see [Premium Accounts](#premium-accounts)).

### Synonyms

Select a language under `Settings / LanguageTool / Find synonyms` (English or German) to enable synonyms. Then select a single word and run "Show Synonyms" or choose "Synonyms" from the context menu. The word is underlined, and the synonyms are shown as its suggestions.

## Note-Specific Configuration

You can overwrite various configuration options in notes.
This allows you to customize LanguageTool for a specific note.
The following settings can be in the note's properties:

```md
---
lt-language: en-US # text: language code or "auto"
lt-picky: true # checkbox: Provide more style suggestions
lt-autoCheck: true # checkbox: Check as you type
lt-dictionary: # list: Ignored words
  - foo
  - bar
lt-disabledRules: # list: Ignored rules
  - ARROWS
lt-disabledCategories: # list: Ignored categories
  - STYLE
---

# Some Note...
```

The language, picky, and auto-check properties override the global settings. The dictionary, disabled rules, and disabled categories are added to the global lists.

## Premium Accounts

We support LanguageTool Premium.

> ⚠️ Please report any bugs, issues, or suggestions related to this plugin to us (this GitHub repository) directly and **_not_** to LanguageTool, as this is an unofficial community plugin.

You (obviously) need a premium account and an API key to use the premium features.
You can generate your API key at <https://languagetool.org/editor/settings/access-tokens>

In the plugin settings, set `Endpoint` to `premium` and enter your email as `API username` and your API key. The server URL is configured automatically.

To sync your spellcheck dictionary with your LanguageTool account, enable `Settings / LanguageTool / Spellcheck dictionary / Sync with LanguageTool`.

## Preferred languages

Under **Language → Preferred languages**, select multiple languages to favor during automatic detection. These are hints, not a restriction: other languages may still be detected. Static language selection takes precedence; regional spelling remains controlled by **Language varieties**. Detection bias depends on the server's language-detection setup (for example, fastText).

## Tests

- `bun test` runs unit tests and real-server integration tests together.
- `bun run test:unit` runs only unit tests, without Java or network access.
- `bun run test:integration` requires Java 21+, `curl`, and `unzip`. On the first run it downloads the latest LanguageTool snapshot (roughly 263 MB) into ignored `resources/`, then starts a temporary local server and shuts it down after testing. Later runs reuse the cached download. Delete `resources/LanguageTool-latest-snapshot.zip` and `resources/languagetool-integration-server/` to fetch a newer snapshot.

## Manually Installing the Plugin

- Run `bun install` and `bun run build` in the root directory of the repository, or download the files below from the latest release.
- Copy `main.js`, `styles.css`, and `manifest.json` to your vault `VaultFolder/.obsidian/plugins/languagetool/`.
