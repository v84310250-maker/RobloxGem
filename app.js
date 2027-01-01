const views = [...document.querySelectorAll(".view")];
const navItems = [...document.querySelectorAll(".nav-item")];
const breadcrumb = document.getElementById("breadcrumb-current");
const memoryInput = document.getElementById("memory-input");
const memoryStatus = document.getElementById("memory-status-text");
const memoryButtons = [document.getElementById("save-memory-button"), document.getElementById("memory-page-save")];
const toast = document.getElementById("toast");
const studioDialog = document.getElementById("studio-dialog");
const accountDialog = document.getElementById("account-dialog");
const accountForm = document.getElementById("account-form");
const accountButton = document.getElementById("account-button");
const accountLogout = document.getElementById("account-logout");
const manifestInput = document.getElementById("manifest-input");
const manifestResults = document.getElementById("manifest-results");
let account = null;
let currentMemory = "";
let pendingMemory = "";
let currentBlueprint = null;
let currentManifest = null;
let authMode = "login";
let toastTimer;
let lastAssistantResponse = "";
let speechRecognition = null;

const GAME_TEMPLATES = {
  "fighter-runner": {
    label: "Fighter Runner",
    loop: "Run an obstacle lane → collect coins → strike training targets → reach checkpoints → finish the course.",
    milestones: ["Create a bright, readable run lane with a safe starting spawn.", "Add server-owned coin, target, checkpoint, and finish scoring.", "Tune obstacle spacing and test the course with multiple players."],
    tree: ["Workspace/FighterRunner/Track", "Workspace/FighterRunner/Checkpoints", "Workspace/FighterRunner/Pickups", "Workspace/FighterRunner/Targets", "ServerScriptService/FighterRunnerGameLoop.server.lua"],
    guardrail: "The server awards coins, target hits, checkpoints, and wins. No client can set its own score; progress is session-only until DataStore saving is implemented.",
  },
  "cozy-simulator": {
    label: "Cozy simulator",
    loop: "Gather materials → grow or craft something → earn a reward → decorate or unlock a new area.",
    milestones: ["Build one welcoming starter area and a clear spawn point.", "Add one server-owned collection and crafting loop.", "Playtest reward timing before adding more currencies."],
    tree: ["Workspace/World", "Workspace/SpawnLocation", "ServerScriptService/ProgressService.server.lua", "ReplicatedStorage/Remotes", "StarterGui/HUD", "StarterPlayer/StarterPlayerScripts/Controls.client.lua"],
    guardrail: "The server validates harvests, trades, and rewards. If progress is saved later, use versioned DataStore records and server-only writes.",
  },
  obby: {
    label: "Obstacle course",
    loop: "Choose a route → learn an obstacle → reach a checkpoint → try the next challenge.",
    milestones: ["Build a short, readable first stage with a safe spawn.", "Add server-validated checkpoints and a clear reset path.", "Test jumps at different device sizes and network conditions."],
    tree: ["Workspace/Stages", "Workspace/Checkpoints", "ServerScriptService/CheckpointService.server.lua", "ReplicatedStorage/Remotes", "StarterGui/ProgressHUD", "StarterPlayer/StarterPlayerScripts/Camera.client.lua"],
    guardrail: "The server decides checkpoint progress. Treat touch events as requests and validate stage order before awarding a save.",
  },
  tycoon: {
    label: "Tycoon",
    loop: "Claim a plot → earn currency from owned machines → buy an upgrade → expand the factory.",
    milestones: ["Create one claimable plot and one earnable upgrade.", "Keep ownership, prices, and currency on the server.", "Test simultaneous purchases and duplicate requests."],
    tree: ["Workspace/Plots", "ServerScriptService/TycoonService.server.lua", "ServerStorage/UpgradeModels", "ReplicatedStorage/Remotes", "StarterGui/TycoonHUD", "StarterPlayer/StarterPlayerScripts/Shop.client.lua"],
    guardrail: "Never accept a client-provided currency balance or price. The server checks ownership, cost, and purchase rate.",
  },
  roleplay: {
    label: "Roleplay",
    loop: "Choose a role → visit a shared place → join a safe activity → unlock cosmetic choices.",
    milestones: ["Create a small public space with clear navigation.", "Add optional roles and cosmetic-only progression.", "Use Roblox's TextChatService defaults for chat and filtering."],
    tree: ["Workspace/Town", "ServerScriptService/RoleService.server.lua", "ReplicatedStorage/Shared", "StarterGui/RoleMenu", "StarterPlayer/StarterPlayerScripts/Interaction.client.lua"],
    guardrail: "Do not collect real names, ages, locations, or contact details. Keep chat on Roblox's official filtering path.",
  },
  "tower-defense": {
    label: "Tower defense",
    loop: "Prepare a lane → place a tower → defend against a wave → earn a measured upgrade.",
    milestones: ["Build one enemy route and one server-spawned wave.", "Validate tower range, placement, and upgrade costs on the server.", "Balance wave timing in playtests before adding monetization."],
    tree: ["Workspace/Map/EnemyPath", "ServerScriptService/WaveService.server.lua", "ServerScriptService/TowerService.server.lua", "ServerStorage/EnemyModels", "ReplicatedStorage/Remotes", "StarterGui/BuildHUD"],
    guardrail: "The server owns wave state, tower placement, damage, and rewards. Avoid paid randomized rewards; test economy pacing.",
  },
  fighting: {
    label: "Fighting arena",
    loop: "Read an opponent → commit to an attack → dodge or block → earn a fair round result.",
    milestones: ["Start with one arena and one clearly telegraphed attack.", "Check attack cooldown, range, and line-of-sight on the server.", "Test latency and two-player edge cases before expanding combat."],
    tree: ["Workspace/Arena", "ServerScriptService/CombatService.server.lua", "ReplicatedStorage/Remotes/AttackRequest", "ReplicatedStorage/Shared/CombatConfig.lua", "StarterGui/CombatHUD", "StarterPlayer/StarterPlayerScripts/CombatInput.client.lua"],
    guardrail: "The client sends intent only. The server validates rate, distance, state, and target before applying damage.",
  },
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function updateMemoryUI() {
  memoryButtons.forEach((button) => {
    button.innerHTML = currentMemory ? 'Update saved memory <span>↗</span>' : 'Save progress &amp; memory <span>↗</span>';
  });
  memoryStatus.textContent = !account
    ? "Sign in to save"
    : currentMemory
      ? "Saved to your account"
      : "Nothing saved yet";
}

function updateAccountUI() {
  accountButton.textContent = account ? account.handle : "Sign in";
  accountButton.setAttribute("aria-label", account ? `Account ${account.handle}` : "Sign in or create account");
  const profileTitle = document.querySelector(".profile-copy strong");
  const profileSubtitle = document.querySelector(".profile-copy small");
  const avatar = document.querySelector(".profile-button .avatar");
  profileTitle.textContent = account ? `${account.handle}’s workspace` : "Guest workspace";
  profileSubtitle.textContent = account ? "Free account" : "Sign in to save memory";
  avatar.textContent = account ? account.handle.charAt(0).toUpperCase() : "?";
  document.getElementById("chat-memory-status").textContent = account
    ? "Game-design notes auto-save to your account; chat transcripts are not stored."
    : "Sign in to auto-save game-design notes. Chat transcripts are not stored.";
}

async function loadMemory() {
  if (!account) {
    currentMemory = "";
    updateMemoryUI();
    return;
  }
  const result = await api("/api/memory");
  currentMemory = result.content;
  memoryInput.value = currentMemory;
  updateMemoryUI();
}

async function refreshSession() {
  try {
    const result = await api("/api/session");
    account = result.account;
    updateAccountUI();
    await loadMemory();
  } catch (error) {
    console.error("Could not restore the RobloxGem session.", error);
    showToast("Couldn't connect to the account service. Try refreshing the page.");
  }
}

function speakLatestResponse(showUnavailableMessage = true) {
  if (!lastAssistantResponse || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    if (showUnavailableMessage) showToast("Spoken replies aren't available in this browser.");
    return;
  }
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(lastAssistantResponse));
}

function navigate(viewName) {
  const titles = {
    home: "Home",
    chat: "Chat & build",
    projects: "My projects",
    memories: "Saved memory",
    inspector: "Studio inspector",
  };
  views.forEach((view) => view.classList.toggle("active", view.id === `view-${viewName}`));
  navItems.forEach((item) => item.classList.toggle("active", item.dataset.view === viewName));
  breadcrumb.textContent = titles[viewName] || "Home";
  if (viewName === "memories" && account) memoryInput.value = currentMemory;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function saveMemory(memory = memoryInput.value.trim()) {
  if (!memory) {
    memoryInput.focus();
    showToast("Add a note first, then save your memory.");
    return false;
  }
  if (!account) {
    pendingMemory = memory;
    openAccountDialog("signup");
    showToast("Create a free account to save this memory privately.");
    return false;
  }
  try {
    const result = await api("/api/memory", {
      method: "PUT",
      body: JSON.stringify({ content: memory }),
    });
    currentMemory = result.content;
    memoryInput.value = currentMemory;
    updateMemoryUI();
    showToast("Memory saved to your account.");
    return true;
  } catch (error) {
    console.error("Could not save account memory.", error);
    showToast(error.message);
    return false;
  }
}

function openAccountDialog(mode = account ? "account" : "login") {
  if (mode === "account" && account) {
    document.getElementById("account-title").textContent = `Signed in as ${account.handle}.`;
    document.getElementById("account-description").textContent = "Your project memory is saved to this account on this app.";
    accountForm.hidden = true;
    document.querySelector(".account-switch-copy").hidden = true;
    document.querySelector(".account-safety").hidden = true;
    accountLogout.hidden = false;
  } else {
    accountForm.hidden = false;
    document.querySelector(".account-switch-copy").hidden = false;
    document.querySelector(".account-safety").hidden = false;
    accountLogout.hidden = true;
    setAuthMode(mode);
  }
  accountDialog.showModal();
}

function setAuthMode(mode) {
  authMode = mode;
  const signingUp = mode === "signup";
  document.getElementById("account-title").textContent = signingUp ? "Create your free account." : "Sign in to your workspace.";
  document.getElementById("account-description").textContent = signingUp
    ? "Choose an account name and password. No email or personal profile details needed."
    : "Your project memory stays with your account. No email or personal profile details needed.";
  document.getElementById("account-submit").innerHTML = signingUp ? "Create free account <span>→</span>" : "Sign in <span>→</span>";
  document.getElementById("account-switch-label").textContent = signingUp ? "Already have an account?" : "New to RobloxGem?";
  document.getElementById("account-switch").textContent = signingUp ? "Sign in" : "Create a free account";
  document.getElementById("account-password").autocomplete = signingUp ? "new-password" : "current-password";
}

async function submitAccountForm(event) {
  event.preventDefault();
  const handle = document.getElementById("account-handle").value.trim();
  const password = document.getElementById("account-password").value;
  const submitButton = document.getElementById("account-submit");
  submitButton.disabled = true;
  try {
    const result = await api(authMode === "signup" ? "/api/signup" : "/api/login", {
      method: "POST",
      body: JSON.stringify({ handle, password }),
    });
    account = result.account;
    updateAccountUI();
    const memoryToSave = pendingMemory;
    pendingMemory = "";
    await loadMemory();
    if (memoryToSave) {
      const mergedMemory = authMode === "signup"
        ? memoryToSave
        : [...new Set([currentMemory, memoryToSave].filter(Boolean))].join("\n\n");
      const saved = await saveMemory(mergedMemory);
      if (!saved) return;
    }
    accountDialog.close();
    accountForm.reset();
    showToast(authMode === "signup" ? "Your free account is ready." : "Welcome back.");
  } catch (error) {
    console.error("Account request failed.", error);
    showToast(error.message);
  } finally {
    submitButton.disabled = false;
  }
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function renderManifest(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest) || !Array.isArray(manifest.instances)) {
    throw new Error("This JSON doesn't look like a RobloxGem place manifest. Expected an object with an instances array.");
  }
  if (manifest.instances.length > 50_000) throw new Error("This manifest is too large to inspect in the browser.");
  currentManifest = manifest;
  const instances = manifest.instances.filter((instance) => instance && typeof instance === "object");
  const scriptClasses = new Set(["Script", "LocalScript", "ModuleScript"]);
  const scripts = instances.filter((instance) => scriptClasses.has(instance.className));
  const partClasses = new Set(["Part", "MeshPart", "UnionOperation", "WedgePart", "CornerWedgePart", "TrussPart", "SpawnLocation", "Seat", "VehicleSeat"]);
  const parts = instances.filter((instance) => partClasses.has(instance.className));
  const names = new Map();
  for (const instance of instances) {
    if (typeof instance.name !== "string" || !instance.name) continue;
    names.set(instance.name, (names.get(instance.name) || 0) + 1);
  }
  const duplicates = [...names.entries()].filter(([, count]) => count > 1).map(([name, count]) => `${name} (${count})`);
  const scriptRows = scripts.slice(0, 100).map((script) => `<li>${escapeHTML(script.className)} — ${escapeHTML(script.path || script.name || "Unknown path")}</li>`);
  const warnings = [];
  for (const part of parts) {
    if (part.anchored === false) warnings.push(`Unanchored part: ${part.path || part.name || "Unknown path"}`);
    if (part.canCollide === false) warnings.push(`Non-colliding part: ${part.path || part.name || "Unknown path"}`);
  }
  const propertyRows = parts.slice(0, 60).map((part) => {
    const properties = [
      `Anchored: ${part.anchored ?? "unknown"}`,
      `CanCollide: ${part.canCollide ?? "unknown"}`,
      part.material ? `Material: ${part.material}` : "",
      part.transparency !== undefined ? `Transparency: ${part.transparency}` : "",
      part.position ? `Position: ${JSON.stringify(part.position)}` : "",
      part.size ? `Size: ${JSON.stringify(part.size)}` : "",
      part.color ? `Color: ${JSON.stringify(part.color)}` : "",
      part.attributes && Object.keys(part.attributes).length ? `Attributes: ${JSON.stringify(part.attributes)}` : "",
    ].filter(Boolean).join(" · ");
    return `<li>${escapeHTML(part.path || part.name || "Unknown path")} — ${escapeHTML(properties)}</li>`;
  });
  const classRows = Object.entries(manifest.classCounts || {})
    .sort((left, right) => right[1] - left[1])
    .slice(0, 12)
    .map(([className, count]) => `<li>${escapeHTML(className)}: ${Number(count).toLocaleString()}</li>`);
  manifestResults.innerHTML = `
    <h3>${escapeHTML(manifest.placeName || "Place manifest")}</h3>
    <div class="manifest-stats">
      <span class="manifest-stat">${instances.length.toLocaleString()} instances</span>
      <span class="manifest-stat">${scripts.length.toLocaleString()} scripts</span>
      <span class="manifest-stat">${parts.length.toLocaleString()} parts</span>
      <span class="manifest-stat">${duplicates.length.toLocaleString()} duplicate names</span>
      <span class="manifest-stat">${warnings.length.toLocaleString()} part warnings</span>
    </div>
    <strong>Script locations</strong>
    <ul>${scriptRows.length ? scriptRows.join("") : "<li>No scripts in this manifest.</li>"}</ul>
    ${scripts.length > 100 ? `<p>Showing the first 100 of ${scripts.length} scripts.</p>` : ""}
    ${classRows.length ? `<strong>Most common classes</strong><ul>${classRows.join("")}</ul>` : ""}
    ${propertyRows.length ? `<strong>Part properties (first ${propertyRows.length})</strong><ul>${propertyRows.join("")}</ul>` : ""}
    ${duplicates.length ? `<strong>Duplicate names</strong><ul>${duplicates.slice(0, 100).map((name) => `<li>${escapeHTML(name)}</li>`).join("")}</ul>` : ""}
    ${warnings.length ? `<strong class="manifest-warning">Parts to review</strong><ul>${warnings.slice(0, 100).map((warning) => `<li>${escapeHTML(warning)}</li>`).join("")}</ul>` : ""}
  `;
  manifestResults.hidden = false;
}

function appendChatMessage(role, text, options = {}) {
  const article = document.createElement("article");
  article.className = `chat-message ${role === "user" ? "user-message" : "assistant-message"}`;
  const avatar = document.createElement("span");
  avatar.className = "chat-avatar";
  avatar.textContent = role === "user" ? (account?.handle?.charAt(0).toUpperCase() || "?") : "✦";
  const bubble = document.createElement("div");
  bubble.className = "chat-bubble";
  const speaker = document.createElement("strong");
  speaker.textContent = role === "user" ? (account?.handle || "You") : "RobloxGem";
  bubble.append(speaker);
  for (const paragraphText of text.split("\n").filter(Boolean)) {
    const paragraph = document.createElement("p");
    paragraph.textContent = paragraphText;
    bubble.append(paragraph);
  }
  for (const linkInfo of options.links || []) {
    const link = document.createElement("a");
    link.href = linkInfo.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = linkInfo.label;
    const paragraph = document.createElement("p");
    paragraph.append(link);
    bubble.append(paragraph);
  }
  if (options.action === "copy-blueprint") {
    const action = document.createElement("button");
    action.className = "chat-tool-button";
    action.type = "button";
    action.textContent = "Copy plan for Studio Builder";
    action.addEventListener("click", () => copyCurrentBlueprint());
    const paragraph = document.createElement("p");
    paragraph.append(action);
    bubble.append(paragraph);
  }
  if (options.memorySaved) {
    const badge = document.createElement("span");
    badge.className = "chat-memory-badge";
    badge.textContent = "✧ Project note saved to account memory";
    bubble.append(badge);
  }
  article.append(avatar, bubble);
  document.getElementById("chat-messages").append(article);
  document.getElementById("chat-messages").scrollTop = document.getElementById("chat-messages").scrollHeight;
  if (role === "assistant") {
    lastAssistantResponse = text;
    if (document.getElementById("chat-auto-speak").checked) speakLatestResponse(false);
  }
}

function containsPersonalInformation(text) {
  const patterns = [
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
    /\b(?:\+?\d[\d(). -]{7,}\d)\b/,
    /\b\d{1,5}\s+[A-Z0-9.' -]+\s+(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr)\b/i,
    /\b(?:my real name|my (?:home )?address|my phone(?: number)?|my email(?: address)?|my age|my birthday|my password|my passcode|my roblox password|my location|email is|phone is)\b/i,
    /\b(?:i am|i'm)\s+\d{1,2}\s*(?:years? old|yo)\b/i,
    /\b(?:secret key|access token|credit card|robux password|years old|birthday|born on)\b/i,
  ];
  return patterns.some((pattern) => pattern.test(text));
}

function chatMemoryCandidate(message) {
  const text = message.trim();
  const explicit = /\b(?:remember|save memory|save this|save that|save it|save my memory|don't forget|keep in mind)\b/i.test(text);
  const correction = /\b(?:correction|that was wrong|you were wrong|not correct|incorrect|mistake|actually)\b/i.test(text);
  const question = /^\s*(?:how|what|why|when|where|can you|could you|do you|is|are)\b/i.test(text);
  const gameTopic = /\b(?:roblox|games?|obby|tycoon|simulator|roleplay|tower defense|viewmodels?|view model|animations?|luau|scripts?|modules?|projects?|checkpoints?|combat|npc|maps?|build|servers?|clients?|gui|weapons?)\b/i.test(text);
  const projectStatement = /\b(?:i (?:want|like|prefer)|my (?:favorite|preferred)|my game|for (?:my|this) game|our game|the game should|we decided|always use|build (?:a|an|me)|make (?:a|an|me)|create (?:a|an|me|my|our))\b/i.test(text);
  if (!explicit && !correction && (question || !gameTopic || !projectStatement)) return null;
  if (containsPersonalInformation(text)) return { blocked: true };
  const prefix = explicit ? "Saved project note" : correction ? "Project correction" : "Project preference";
  return { entry: `${prefix}: ${text.slice(0, 1800)}` };
}

async function saveChatMemory(message) {
  const candidate = chatMemoryCandidate(message);
  if (!candidate) return { saved: false };
  if (candidate.blocked) return { saved: false, blocked: true };
  if (!account) {
    const queued = [pendingMemory, candidate.entry].filter(Boolean).join("\n\n");
    if (queued.length <= 10_000) pendingMemory = queued;
    if (/\b(?:save memory|save this|save that|save it|save my memory|remember|don't forget)\b/i.test(message)) {
      openAccountDialog("signup");
    }
    return { saved: false, needsAccount: true, full: queued.length > 10_000 };
  }
  const notes = currentMemory.split(/\n\n+/).filter(Boolean);
  if (notes.some((note) => note.toLowerCase() === candidate.entry.toLowerCase())) {
    return { saved: true, duplicate: true };
  }
  const updatedMemory = [currentMemory, candidate.entry].filter(Boolean).join("\n\n");
  if (updatedMemory.length > 10_000) return { saved: false, full: true };
  try {
    const result = await api("/api/memory", {
      method: "PUT",
      body: JSON.stringify({ content: updatedMemory }),
    });
    currentMemory = result.content;
    memoryInput.value = currentMemory;
    updateMemoryUI();
    document.getElementById("chat-memory-status").textContent = "Saved this game-design note to your account memory.";
    return { saved: true };
  } catch (error) {
    console.error("Could not auto-save chat memory.", error);
    return { saved: false, error: error.message };
  }
}

function manifestSummary() {
  const instances = currentManifest.instances;
  const scripts = instances.filter((instance) => ["Script", "LocalScript", "ModuleScript"].includes(instance.className));
  const parts = instances.filter((instance) => ["Part", "MeshPart", "UnionOperation", "WedgePart", "CornerWedgePart", "TrussPart", "SpawnLocation", "Seat", "VehicleSeat"].includes(instance.className));
  const duplicateCount = Object.keys(currentManifest.duplicateNames || {}).length;
  const scriptList = scripts.slice(0, 12).map((script) => `${script.className}: ${script.path || script.name || "unknown path"}`);
  const partList = parts.slice(0, 8).map((part) => {
    const attributes = part.attributes && Object.keys(part.attributes).length ? `; attributes ${JSON.stringify(part.attributes)}` : "";
    return `${part.path || part.name || "part"}: ${part.material || "material unknown"}, anchored ${part.anchored ?? "unknown"}, collides ${part.canCollide ?? "unknown"}${attributes}`;
  });
  return [
    `${currentManifest.placeName || "This place"} has ${instances.length.toLocaleString()} listed instances and ${scripts.length} scripts.`,
    `The manifest reports ${duplicateCount} duplicate-name groups.`,
    scriptList.length ? `Script locations:\n${scriptList.join("\n")}` : "No scripts were listed.",
    scripts.length > 12 ? `There are ${scripts.length - 12} more scripts in the manifest.` : "",
    partList.length ? `Part properties:\n${partList.join("\n")}` : "",
    parts.length > 8 ? `There are ${parts.length - 8} more parts in the manifest.` : "",
    "This is a manifest-only read. It does not include script source or run a playtest.",
  ].filter(Boolean).join("\n");
}

function answerChat(message) {
  const value = message.toLowerCase();
  if (/\b(viewmodel|view model|first[- ]person arms?)\b/.test(value)) {
    return {
      text: "For a first-person viewmodel, keep the cosmetic arms and weapon local under the player's CurrentCamera, and animate them with an AnimationController and Animator. Put input and camera presentation in a LocalScript under StarterPlayerScripts; keep damage, ammo, cooldowns, and hit validation on the server. Use a matching rig and an animation asset you own or are allowed to use. I can draft a starter blueprint, but this prototype cannot create or test the model in Studio.",
      links: [
        { label: "Roblox Creator Documentation", href: "https://create.roblox.com/docs" },
        { label: "YouTube viewmodel topic search", href: `https://www.youtube.com/results?search_query=${encodeURIComponent("Roblox first person viewmodel " + message)}` },
      ],
    };
  }
  if (/\b(animation|animate|animator)\b/.test(value)) {
    return {
      text: "A Roblox animation is authored for a compatible rig in the Animation Editor and played through an Animator. Character animations that other players need to see should be started through the character's server-created Animator; a first-person-only viewmodel can stay local. Keep cosmetic motion separate from server-authoritative gameplay, and test the rig and animation permissions in a test place.",
      links: [
        { label: "Roblox Creator Documentation", href: "https://create.roblox.com/docs" },
        { label: "YouTube animation topic search", href: `https://www.youtube.com/results?search_query=${encodeURIComponent("Roblox animation system " + message)}` },
      ],
    };
  }
  if (/\b(module.?script|localscript|local script|what is a script|what does a script|server script|luau)\b/.test(value)) {
    return {
      text: "Script runs Luau on the server; put game rules in ServerScriptService and server-only templates in ServerStorage. LocalScript runs for one player, commonly in StarterPlayerScripts, StarterCharacterScripts, or StarterGui. ModuleScript is reusable code loaded with require; put shared, non-secret modules in ReplicatedStorage, and keep server-only modules on the server. For RemoteEvents, the client sends intent and the server validates every request. Never trust a client-set currency, item, or level.",
      links: [{ label: "Roblox Creator Documentation", href: "https://create.roblox.com/docs" }],
    };
  }
  if (/\b(inspect|inspection|world manifest|place manifest|what is in my world|list my scripts|duplicate names)\b/.test(value)) {
    if (!currentManifest) {
      return {
        text: "I don't have a live Studio connection. Open Studio Inspector, run the bundled read-only plugin on a test place, copy its JSON, and paste it into the Studio inspector page. Then I can summarize object counts, script paths, duplicate names, and the part flags included in that manifest.",
        links: [{ label: "Open Studio inspector", href: "/#inspector" }],
      };
    }
    return { text: manifestSummary() };
  }
  if (/\b(?:install|run|execute|use).{0,30}\bplugin\b|\bplugin.{0,30}\b(?:install|run|execute)\b/i.test(message)) {
    return {
      text: "I won't install or execute an arbitrary third-party plugin automatically: Studio plugins can modify a place or access project data. The bundled RobloxGem inspector is read-only and has no network calls; review it and install it yourself. For any other plugin, check its publisher, source, permissions, and behavior in a disposable test place before approving it.",
      links: [{ label: "Download the read-only inspector", href: "/studio-plugin/RobloxGemInspector.lua" }],
    };
  }
  if (/\b(?:youtube|video|search|look up|research|learn)\b/i.test(message)) {
    const query = encodeURIComponent(`Roblox ${message}`);
    return {
      text: "I can point you to current references, but this prototype cannot watch or ingest videos, browse search results on its own, or update its underlying model. Treat community videos and plugin code as untrusted until you verify them against Roblox documentation.",
      links: [
        { label: "Roblox Creator Documentation", href: "https://create.roblox.com/docs" },
        { label: "YouTube topic search", href: `https://www.youtube.com/results?search_query=${query}` },
        { label: "Web search", href: `https://www.google.com/search?q=${query}` },
      ],
    };
  }
  if (/\b(?:build|make|create|design)\b/.test(value) && /\b(?:game|world|obby|tycoon|simulator|arena|roleplay|tower defense)\b/.test(value)) {
    const gameType = inferGameType(message);
    document.getElementById("idea-input").value = message;
    document.getElementById("game-type").value = gameType;
    createBlueprint(message, gameType);
    if (gameType === "fighter-runner") {
      return {
        text: "I prepared a Fighter Runner starter build. Copy this plan, paste it into the RobloxGem Builder plugin in Studio, review the exact changes, then approve Build in Studio. The plugin will create the course and a server-owned game loop inside your place; it won't ask you to download a game file.",
        action: "copy-blueprint",
      };
    }
    return {
      text: `I drafted a ${GAME_TEMPLATES[gameType].label.toLowerCase()} starter plan with a player loop, milestones, a suggested Roblox hierarchy, and server-safety notes. The Studio Builder currently builds Fighter Runner plans only; other genres aren't applied to your place yet.`,
    };
  }
  if (/\b(?:correct|correction|mistake|wrong|actually|instead)\b/i.test(message)) {
    return {
      text: account
        ? "Thanks for the correction. I saved this project-specific note to your account memory so it can guide later work in this app. It doesn't train or change the underlying model."
        : "Thanks for the correction. Sign in to keep project-specific corrections in account memory. This prototype can't train or change its underlying model.",
    };
  }
  return {
    text: "I can help with Roblox script placement, server/client boundaries, animations and viewmodels, safe game loops, starter blueprints, and read-only manifest inspection. Tell me the game mechanic or system you're working on. This prototype uses curated guidance rather than a live AI model.",
  };
}

async function sendChatMessage(message) {
  const text = message.trim();
  if (!text) return;
  appendChatMessage("user", text);
  const memoryResult = await saveChatMemory(text);
  const answer = answerChat(text);
  if (memoryResult.blocked) {
    answer.text += "\nI didn't save that note because it appears to contain personal or account information. Keep those details out of RobloxGem.";
  } else if (memoryResult.needsAccount && !account) {
    answer.text += "\nSign in or create a free account to enable account memory; this chat itself isn't saved.";
  } else if (memoryResult.full) {
    answer.text += "\nI couldn't auto-save this note because your account memory is full. Review or shorten it on the Saved memory page.";
  } else if (memoryResult.error) {
    answer.text += `\nThe note wasn't saved: ${memoryResult.error}`;
  }
  appendChatMessage("assistant", answer.text, {
    links: answer.links,
    action: answer.action,
    memorySaved: memoryResult.saved,
  });
}

document.getElementById("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = document.getElementById("chat-input");
  const message = input.value.trim();
  if (!message) return;
  input.value = "";
  await sendChatMessage(message);
});

document.getElementById("chat-speak").addEventListener("click", () => {
  speakLatestResponse();
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const micButton = document.getElementById("chat-mic");
if (!SpeechRecognition) {
  micButton.disabled = true;
  micButton.title = "Speech recognition isn't available in this browser.";
} else {
  speechRecognition = new SpeechRecognition();
  speechRecognition.lang = "en-US";
  speechRecognition.interimResults = false;
  speechRecognition.continuous = false;
  speechRecognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript?.trim();
    if (transcript) {
      const input = document.getElementById("chat-input");
      input.value = [input.value.trim(), transcript].filter(Boolean).join(" ");
      input.focus();
    }
  };
  speechRecognition.onerror = (event) => showToast(event.error === "not-allowed" ? "Microphone permission was denied." : "Speech recognition couldn't capture that. You can type instead.");
  speechRecognition.onend = () => {
    micButton.textContent = "Talk";
    micButton.dataset.listening = "false";
  };
  micButton.addEventListener("click", () => {
    try {
      if (micButton.dataset.listening === "true") {
        speechRecognition.stop();
      } else {
        micButton.textContent = "Listening…";
        micButton.dataset.listening = "true";
        speechRecognition.start();
      }
    } catch (error) {
      micButton.textContent = "Talk";
      micButton.dataset.listening = "false";
      console.error("Speech recognition could not start.", error);
      showToast("Couldn't start speech recognition. Check microphone permissions.");
    }
  });
}

navItems.forEach((item) => item.addEventListener("click", () => navigate(item.dataset.view)));
document.querySelectorAll("[data-view]").forEach((item) => {
  if (!item.classList.contains("nav-item")) item.addEventListener("click", () => navigate(item.dataset.view));
});

document.getElementById("save-memory-button").addEventListener("click", async () => {
  const idea = document.getElementById("idea-input").value.trim();
  if (!idea) {
    navigate("memories");
    if (account) memoryInput.value = currentMemory;
    memoryInput.focus();
    showToast("Add a game idea or memory, then save your progress.");
    return;
  }
  const notes = currentMemory.trim().split(/\n\n+/).filter((note) => note && !note.startsWith("Current progress:"));
  const updatedMemory = [...notes, `Current progress: ${idea}`].join("\n\n");
  memoryInput.value = updatedMemory;
  await saveMemory(updatedMemory);
});
document.getElementById("memory-page-save").addEventListener("click", () => saveMemory());

document.querySelectorAll("[data-project]").forEach((card) => card.addEventListener("click", () => {
  navigate("home");
  document.getElementById("idea-input").value = `Continue working on ${card.dataset.project}. `;
  document.getElementById("idea-input").focus();
}));

const openStudioDialog = () => studioDialog.showModal();
document.getElementById("top-connect").addEventListener("click", openStudioDialog);
document.getElementById("sidebar-connect").addEventListener("click", openStudioDialog);
document.getElementById("modal-close").addEventListener("click", () => studioDialog.close());
document.getElementById("modal-done").addEventListener("click", () => studioDialog.close());

accountButton.addEventListener("click", () => openAccountDialog(account ? "account" : "login"));
document.querySelector(".profile-button").addEventListener("click", () => openAccountDialog(account ? "account" : "login"));
document.getElementById("account-close").addEventListener("click", () => accountDialog.close());
document.getElementById("account-switch").addEventListener("click", () => setAuthMode(authMode === "signup" ? "login" : "signup"));
document.getElementById("blueprint-copy-close").addEventListener("click", () => document.getElementById("blueprint-copy-dialog").close());
document.getElementById("blueprint-copy-done").addEventListener("click", () => document.getElementById("blueprint-copy-dialog").close());
document.getElementById("blueprint-copy-again").addEventListener("click", () => copyCurrentBlueprint());
accountForm.addEventListener("submit", submitAccountForm);
accountLogout.addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST", body: "{}" });
    account = null;
    currentMemory = "";
    pendingMemory = "";
    currentManifest = null;
    memoryInput.value = "";
    manifestInput.value = "";
    manifestResults.replaceChildren();
    manifestResults.hidden = true;
    document.getElementById("idea-input").value = "";
    document.getElementById("game-plan").replaceChildren();
    document.getElementById("game-plan").hidden = true;
    currentBlueprint = null;
    document.getElementById("chat-messages").innerHTML = '<article class="chat-message assistant-message"><span class="chat-avatar">✦</span><div class="chat-bubble"><strong>RobloxGem</strong><p>Tell me what you want to make or ask how a Roblox system works. I can prepare a starter build for the RobloxGem Studio Builder plugin; it shows you the changes and waits for your approval before editing your place.</p></div></article>';
    updateAccountUI();
    updateMemoryUI();
    accountDialog.close();
    showToast("You’ve signed out.");
  } catch (error) {
    console.error("Could not sign out.", error);
    showToast(error.message);
  }
});

function createBlueprint(idea, gameType) {
  const template = GAME_TEMPLATES[gameType] || GAME_TEMPLATES["cozy-simulator"];
  const title = idea.split(/[.!?\n]/)[0].slice(0, 64) || "Your new Roblox game";
  currentBlueprint = {
    schemaVersion: 1,
    title,
    gameType: template.label,
    concept: idea,
    coreLoop: template.loop,
    firstMilestones: template.milestones,
    instanceTree: template.tree,
    safetyNotes: template.guardrail,
    status: "requires review and explicit approval in the RobloxGem Studio Builder plugin",
  };
  const plan = document.getElementById("game-plan");
  const milestones = template.milestones.map((milestone) => `<li>${escapeHTML(milestone)}</li>`).join("");
  const tree = template.tree.map((item) => escapeHTML(item)).join("\n");
  plan.innerHTML = `
    <div class="game-plan-heading">
      <div><span class="plan-tag">STUDIO STARTER PLAN · REVIEW BEFORE BUILD</span><h3>${escapeHTML(title)}</h3><p>${escapeHTML(idea)}</p></div>
      <button id="blueprint-copy" class="secondary-button plan-download" type="button">Copy for Studio Builder <span>↗</span></button>
    </div>
    <div class="plan-sections">
      <div class="plan-section"><strong>Core player loop</strong><p>${escapeHTML(template.loop)}</p></div>
      <div class="plan-section"><strong>First milestones</strong><ul>${milestones}</ul></div>
      <div class="plan-section plan-tree"><strong>Suggested Roblox hierarchy</strong><code>${tree}</code></div>
      <div class="plan-section"><strong>Safety check</strong><p>${escapeHTML(template.guardrail)}</p></div>
    </div>`;
  plan.hidden = false;
  document.getElementById("blueprint-copy").addEventListener("click", () => copyCurrentBlueprint());
  return currentBlueprint;
}

function inferGameType(text) {
  const value = text.toLowerCase();
  if (/fighter.?runner|fight.{0,20}run/.test(value)) return "fighter-runner";
  if (/tower.?defen[cs]e|tower defense/.test(value)) return "tower-defense";
  if (/tycoon|factory|business/.test(value)) return "tycoon";
  if (/obby|obstacle course|parkour/.test(value)) return "obby";
  if (/role.?play|roleplay|town|hangout/.test(value)) return "roleplay";
  if (/fight|combat|arena|battle/.test(value)) return "fighting";
  return "cozy-simulator";
}

async function copyCurrentBlueprint() {
  if (!currentBlueprint) {
    showToast("Create a starter plan first.");
    return;
  }
  const contents = JSON.stringify(currentBlueprint);
  const copyText = document.getElementById("blueprint-copy-text");
  copyText.value = contents;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
    await navigator.clipboard.writeText(contents);
    const dialog = document.getElementById("blueprint-copy-dialog");
    if (dialog.open) dialog.close();
    showToast("Copied. Paste it into the RobloxGem Builder plugin in Studio.");
  } catch (error) {
    console.error("Could not copy the Studio build plan.", error);
    const dialog = document.getElementById("blueprint-copy-dialog");
    if (!dialog.open) dialog.showModal();
    copyText.focus();
    copyText.select();
    showToast("Clipboard access was blocked. Select the plan and copy it manually.");
  }
}

document.getElementById("generate-button").addEventListener("click", () => {
  const ideaInput = document.getElementById("idea-input");
  const idea = ideaInput.value.trim();
  if (!idea) {
    ideaInput.focus();
    showToast("Add a game idea to create your plan.");
    return;
  }
  createBlueprint(idea, document.getElementById("game-type").value);
  document.getElementById("game-plan").scrollIntoView({ behavior: "smooth", block: "nearest" });
});

document.getElementById("inspect-button").addEventListener("click", () => {
  currentManifest = null;
  try {
    if (manifestInput.value.length > 8_000_000) {
      throw new Error("This manifest is too large to inspect in the browser.");
    }
    const manifest = JSON.parse(manifestInput.value);
    renderManifest(manifest);
  } catch (error) {
    manifestResults.hidden = false;
    manifestResults.innerHTML = `<p class="manifest-warning">${escapeHTML(error.message === "Unexpected end of JSON input" ? "The manifest JSON is incomplete." : error.message)}</p>`;
  }
});

updateAccountUI();
updateMemoryUI();
refreshSession();
window.addEventListener("hashchange", () => {
  const targetView = location.hash.slice(1);
  if (["home", "chat", "projects", "memories", "inspector"].includes(targetView)) navigate(targetView);
});
if (["home", "chat", "projects", "memories", "inspector"].includes(location.hash.slice(1))) {
  navigate(location.hash.slice(1));
}
