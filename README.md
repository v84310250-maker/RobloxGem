# RobloxGem

RobloxGem is an early, free-to-use prototype for keeping Roblox game ideas and project memory together. The game-plan builder offers structured starter templates for six genres; it is not connected to an AI model and does not create or publish a Roblox place.

The **Chat & build** area uses curated local guidance for scripts, modules, animations, viewmodels, and manifest inspection. It does not retain chat transcripts or train a model. Game-specific preferences and corrections are auto-saved to the signed-in account; an explicit “remember/save” request is also saved. Notes that appear to contain personal or account information are skipped. The optional microphone uses browser speech recognition (which may process audio through the browser); RobloxGem itself does not upload or store audio, and captured text is only sent after the user presses Send.

## Run locally

Requires Node.js 18 or newer and no npm packages.

```sh
node server.js
```

Open `http://127.0.0.1:8123`. The server stores account records and saved memory outside the website directory in `~/.robloxgem/accounts.json`, with restrictive local file permissions. Set `ROBLOXGEM_DATA_DIR` to use another storage directory and `PORT` to change the port. Sessions live in server memory and end when the server restarts.

Accounts use a unique account name and password; no email or profile details are collected. Passwords are stored as salted scrypt hashes. Saved project memory is account-scoped, but this local prototype does not encrypt memory contents at rest. Do not use it to store personal details, credentials, or production data.

## Read-only Studio inspector

The Studio Inspector page links to `studio-plugin/RobloxGemInspector.lua`. In Roblox Studio, install the script as a local plugin, open the **RobloxGem** toolbar button, scan a test place, copy the JSON from the plugin window, then paste it into RobloxGem's **Studio inspector** page. The plugin reads instance paths, classes, selected part properties, simple attributes, duplicate names, and basic container counts. It does not read script source, make edits, access Roblox account credentials, call the network, or publish the place. Review user-defined names and attributes before sharing a manifest.

## Current limits

- Sign-in and per-account memory work only against the local Node server; a public deployment needs a properly configured host, HTTPS, durable storage, backups, and security review.
- This prototype has no paid features. A lifetime-free public service cannot be guaranteed without a hosting and AI-inference plan.
- There is no live Studio bridge, approval-and-undo edit pipeline, script analysis, Output/playtest integration, cloud publishing, or AI-generated game code yet. The safe next step is to validate the read-only inspector in a disposable test place.
- The chat can provide official documentation and search links, but it does not automatically browse, watch videos, install third-party plugins, or update its underlying model. Users must review and approve any plugin they install.
