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

## Roblox Studio plugin

Install `studio-plugin/RobloxGemInspector.lua` as a local Studio plugin, then use its **RobloxGem** toolbar buttons. The Inspector scans the open place and exports a manifest; it does not read script source, access account credentials, call the network, or publish the place. Review user-defined names and attributes before sharing a manifest.

To build the supported **Fighter Runner** starter in Studio, choose Fighter Runner in RobloxGem's **Chat & build** area and copy the plan. Paste it into the plugin's **Studio Builder**, click **Review proposed build**, inspect the proposed additions, and explicitly click **Build approved game in Studio**. The plugin creates a new map under `Workspace` and a server game-loop script under `ServerScriptService`; it does not delete existing objects or execute plan text as code. Studio Undo can revert the labeled build as one action. Use a disposable test place and playtest the result before using it in a real project.

## Current limits

- Sign-in and per-account memory work only against the local Node server; a public deployment needs a properly configured host, HTTPS, durable storage, backups, and security review.
- This prototype has no paid features. A lifetime-free public service cannot be guaranteed without a hosting and AI-inference plan.
- The website does not connect to Studio automatically. Plans must be copied into the installed plugin, and the plugin currently builds only its fixed Fighter Runner starter, not arbitrary game requests.
- The plugin does not include player DataStore persistence, generated animations or thumbnails, script analysis, Output/playtest integration, cloud publishing, or an AI model.
- The chat can provide official documentation and search links, but it does not automatically browse, watch videos, install third-party plugins, or update its underlying model. Users must review and approve any plugin they install.
