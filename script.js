/* =========================================================
   Timbre Meander — script.js
   Loads poems from poems/manifest.json and renders one:
   the poem named in ?poem=<slug>, or a random one.
   Provides "new", "copy", and "share" actions.
   ========================================================= */

(() => {
  const POEMS_DIR    = "poems/";
  const MANIFEST_URL = POEMS_DIR + "manifest.json";
  const SITE_NAME    = "Timbre Meander";

  // --- DOM references ---------------------------------------------------
  const $poem        = document.getElementById("poem");
  const $btnNew      = document.getElementById("btn-new");
  const $btnCopy     = document.getElementById("btn-copy");
  const $btnShare    = document.getElementById("btn-share");
  const $toast       = document.getElementById("toast");
  const $themeSelect = document.getElementById("theme-select");

  const THEME_KEY = "timbre-meander-theme";
  const THEMES = ["cyberpunk", "minimal", "dracula", "terminal"];

  // --- Theme handling ----------------------------------------------------
  function applyTheme(theme) {
    const chosen = THEMES.includes(theme) ? theme : "cyberpunk";
    document.documentElement.setAttribute("data-theme", chosen);
    if ($themeSelect) $themeSelect.value = chosen;
    try { localStorage.setItem(THEME_KEY, chosen); } catch (err) { /* ignore */ }
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (err) { /* ignore */ }
    applyTheme(saved || "cyberpunk");
    if ($themeSelect) {
      $themeSelect.addEventListener("change", (e) => applyTheme(e.target.value));
    }
  }

  // --- State -----------------------------------------------------------
  let manifest = [];          // ["whisper-of-october.md", ...]
  let lastFile = null;        // avoid repeating the same poem twice in a row
  let loading = false;
  let currentPoem = { title: "", author: "", body: "", file: null };

  const slugOf = (file) => file.replace(/\.md$/i, "");

  // The address of one poem. The home page stays random; this one doesn't.
  function permalink(file) {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (file) url.searchParams.set("poem", slugOf(file));
    return url.toString();
  }

  // --- Toast helper ----------------------------------------------------
  let toastTimer;
  function toast(message, isError = false) {
    $toast.textContent = message;
    $toast.classList.toggle("error", !!isError);
    $toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove("visible"), 2200);
  }

  // --- Markdown parsing ------------------------------------------------
  // Poems rely on lineation, so single newlines become line breaks.
  function configureMarked() {
    if (window.marked && marked.setOptions) {
      marked.setOptions({ breaks: true, gfm: true });
    }
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Used only if marked.js fails to load: keep stanzas and line breaks.
  function fallbackMarkdown(md) {
    return md
      .split(/\n{2,}/)
      .map((stanza) => "<p>" + escapeHtml(stanza.replace(/\\$/gm, "")).replace(/&amp;nbsp;/g, "&nbsp;").replace(/\n/g, "<br>") + "</p>")
      .join("");
  }

  function fallbackInline(md) {
    return escapeHtml(markdownToPlainText(md));
  }

  /**
   * Parse a poem from markdown.
   * Convention:
   *   # Title
   *   *by Author Name*
   *
   *   poem body...
   */
  function parsePoem(markdown) {
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");

    let title = "";
    let author = "";
    let bodyStart = 0;

    // First non-blank line beginning with "# " is the title.
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("# ")) {
        title = trimmed.replace(/^#\s+/, "").trim();
        bodyStart = i + 1;
      }
      break;
    }

    // Next non-blank line, if italic "*by ...*" or "by ...", is the author.
    for (let i = bodyStart; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) { bodyStart = i + 1; continue; }
      const m = trimmed.match(/^\*?\s*by\s+(.+?)\s*\*?$/i);
      if (m) {
        author = m[1].trim();
        bodyStart = i + 1;
      }
      break;
    }

    const bodyMd = lines.slice(bodyStart).join("\n").trim();
    const bodyHtml = window.marked ? marked.parse(bodyMd) : fallbackMarkdown(bodyMd);

    return {
      title,
      author,
      authorPlain: markdownToPlainText(author),
      bodyHtml,
      bodyText: markdownToPlainText(bodyMd),
    };
  }

  // Strip common inline markdown so the copy/share plain-text version is clean.
  function markdownToPlainText(md) {
    if (!md) return "";
    return md
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")  // images → alt text
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")   // links  → link text
      .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")     // inline code
      .replace(/\*\*([^*]+)\*\*/g, "$1")         // bold **
      .replace(/__([^_]+)__/g, "$1")             // bold __
      .replace(/\*([^*]+)\*/g, "$1")             // italic *
      .replace(/_([^_]+)_/g, "$1")               // italic _
      .replace(/\\$/gm, "")                      // markdown hard-break backslashes
      .replace(/&nbsp;/g, " ")
      .replace(/^>\s?/gm, "");                   // blockquote markers
  }

  // --- Rendering -------------------------------------------------------
  function renderPoem(parsed, file) {
    currentPoem = {
      title:  parsed.title,
      author: parsed.authorPlain || parsed.author,
      body:   parsed.bodyText,
      file,
    };

    // The site name is the page's h1; each poem title is an h2.
    const titleHtml = parsed.title ? `<h2 class="poem-title">${escapeHtml(parsed.title)}</h2>` : "";

    // [Name](url) in the author line becomes a real link.
    const authorInline = parsed.author
      ? (window.marked ? marked.parseInline(parsed.author) : fallbackInline(parsed.author))
      : "";
    const authorHtml = authorInline ? `<p class="author">by ${authorInline}</p>` : "";
    const divider = (parsed.title || parsed.author) ? `<div class="divider" aria-hidden="true"></div>` : "";

    $poem.innerHTML = `${titleHtml}${authorHtml}${divider}<div class="body">${parsed.bodyHtml}</div>`;
    splitIntoLines($poem.querySelector(".body"));
    document.title = parsed.title ? `${parsed.title} · ${SITE_NAME}` : SITE_NAME;
  }

  // Give each line of verse its own box, so a line too long for the screen
  // wraps with a hanging indent (as in print) instead of looking like two lines.
  function splitIntoLines(body) {
    // Newlines between markdown blocks are layout noise, not lineation.
    for (const node of [...body.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent.trim()) node.remove();
    }
    for (const p of body.querySelectorAll("p")) {
      const lines = [[]];
      for (const node of [...p.childNodes]) {
        if (node.nodeName === "BR") { lines.push([]); continue; }
        if (node.nodeType === Node.TEXT_NODE) {
          // marked puts a "\n" after each <br>; drop it at a line start.
          const text = lines[lines.length - 1].length ? node.textContent : node.textContent.replace(/^\n/, "");
          const parts = text.split("\n");
          parts.forEach((part, i) => {
            if (i > 0) lines.push([]);
            if (part) lines[lines.length - 1].push(document.createTextNode(part));
          });
          continue;
        }
        lines[lines.length - 1].push(node);
      }
      p.replaceChildren(...lines.map((nodes) => {
        const span = document.createElement("span");
        span.className = "line";
        if (nodes.length) span.append(...nodes); else span.innerHTML = "&nbsp;";
        return span;
      }));
    }
  }

  function showLoader() {
    $poem.setAttribute("aria-busy", "true");
    $poem.innerHTML = `<div class="poem-loader"><span aria-hidden="true">&#10042;</span><span class="visually-hidden">Finding a poem…</span></div>`;
  }

  function showMessage(text, { retry = false } = {}) {
    $poem.innerHTML = `<div class="poem-message"><p>${escapeHtml(text)}</p>${
      retry ? `<button type="button" class="btn" data-retry>Try another poem</button>` : ""
    }</div>`;
    const $retry = $poem.querySelector("[data-retry]");
    if ($retry) $retry.addEventListener("click", () => loadPoem());
  }

  // --- Poem loading ----------------------------------------------------
  async function loadManifest() {
    try {
      const res = await fetch(MANIFEST_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error("manifest fetch failed: " + res.status);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.poems;
      if (!Array.isArray(list) || list.length === 0) throw new Error("manifest is empty");
      manifest = list;
    } catch (err) {
      console.error(err);
      $poem.removeAttribute("aria-busy");
      showMessage("The poems didn't load. Check your connection and reload the page.");
    }
  }

  function pickRandomFile() {
    if (manifest.length === 1) return manifest[0];
    let pick;
    do {
      pick = manifest[Math.floor(Math.random() * manifest.length)];
    } while (pick === lastFile);
    return pick;
  }

  // Only names listed in the manifest are fetched, never arbitrary paths.
  function fileForSlug(slug) {
    if (!slug) return null;
    return manifest.find((f) => slugOf(f) === slug) || null;
  }

  async function loadPoem(file = pickRandomFile()) {
    if (manifest.length === 0 || loading) return;
    loading = true;
    lastFile = file;

    $poem.classList.add("fading");
    await wait(300);
    showLoader();

    try {
      const res = await fetch(POEMS_DIR + file, { cache: "no-cache" });
      if (!res.ok) throw new Error("poem fetch failed: " + res.status);
      renderPoem(parsePoem(await res.text()), file);
    } catch (err) {
      console.error(err);
      currentPoem = { title: "", author: "", body: "", file: null };
      showMessage("That poem didn't load.", { retry: true });
    } finally {
      $poem.removeAttribute("aria-busy");
      $poem.classList.remove("fading");
      loading = false;
    }
  }

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  // --- Formatting for copy / share -------------------------------------
  function poemAsPlainText() {
    const { title, author, body, file } = currentPoem;
    let out = "";
    if (title)  out += title + "\n";
    if (author) out += "by " + author + "\n";
    if (title || author) out += "\n";
    out += body.trim();
    out += `\n\n— via ${SITE_NAME}: ${permalink(file)}`;
    return out;
  }

  // --- Actions ---------------------------------------------------------
  async function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    // Fallback for older browsers
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    if (!ok) throw new Error("execCommand copy failed");
  }

  async function copyPoem() {
    if (!currentPoem.file) return toast("no poem to copy yet", true);
    try {
      await writeClipboard(poemAsPlainText());
      toast("poem copied");
    } catch (err) {
      console.error(err);
      toast("couldn't copy — select the text instead", true);
    }
  }

  async function sharePoem() {
    if (!currentPoem.file) return toast("no poem to share yet", true);
    const { title } = currentPoem;
    const url = permalink(currentPoem.file);

    if (navigator.share) {
      try {
        // Share the link to this exact poem, not the random home page.
        await navigator.share({ title: title ? `${title} · ${SITE_NAME}` : SITE_NAME, text: title, url });
      } catch (err) {
        if (err && err.name !== "AbortError") {
          console.error(err);
          toast("share failed", true);
        }
      }
      return;
    }

    // No share sheet: copy this poem's link.
    try {
      await writeClipboard(url);
      toast("link to this poem copied");
    } catch (err) {
      console.error(err);
      toast("couldn't copy the link", true);
    }
  }

  // --- Wire up ---------------------------------------------------------
  function bindEvents() {
    $btnNew.addEventListener("click", () => loadPoem());
    $btnCopy.addEventListener("click", copyPoem);
    $btnShare.addEventListener("click", sharePoem);

    // Keyboard shortcut: N for a new poem. Ignored with modifier keys
    // (so Cmd/Ctrl+N still opens a window) and while a form control has focus.
    document.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === "n" || e.key === "N") loadPoem();
    });
  }

  // --- Init ------------------------------------------------------------
  async function init() {
    initTheme();
    configureMarked();
    bindEvents();
    await loadManifest();
    if (manifest.length === 0) return;

    const slug = new URLSearchParams(window.location.search).get("poem");
    const file = fileForSlug(slug);
    if (slug && !file) toast("that poem isn't here — here's another", true);
    await loadPoem(file || pickRandomFile());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
