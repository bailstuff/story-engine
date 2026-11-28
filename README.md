# StoryEngine (Relational Manuscript Outliner)

A lightweight, browser-based relational story engine for managing `Novel`, `Character`, `Act`, `Chapter`, `Scene`, `Scene Sub`, `Beat`, `Layer`, `Timeline`, and `Rule` records over portable plain-text JSON (`story_state.json`) and Markdown exports.

## Running the App
- **GitHub Pages (Recommended for Desktop + Android):** Enable **Settings -> Pages -> Deploy from branch (`main` / `/root`)**. Open your Pages URL in Chrome on Windows, Linux, ChromeOS, or Android.
- **Local Development:** Because ES Modules (`type="module"`) require HTTP(S), run a local static server from the repo root:
  ```bash
  python3 -m http.server 8080# story-engine
https://bailstuff.github.io/story-engine/]
