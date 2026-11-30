"use strict";

(() => {
  const STORAGE_KEY = "tesseract-akademi-done-v2";
  const TOTAL_LESSONS = 10;
  const IS_EN = (document.documentElement.lang || "tr").toLowerCase().startsWith("en");

  const UI = IS_EN
    ? {
        locale: "en-US",
        progress: (c, t) => `${c} / ${t} chapters`,
        markDone: "Mark chapter read",
        unmarkDone: "[READ] Unmark",
        expandAll: "Expand all solutions",
        collapseAll: "Collapse all solutions",
        searchIdle: "Instant search across all 10 chapters + 2 appendices.",
        searchNone: (q) => `No results for "${q}".`,
        searchHits: (all, shown) => `${all} matches (${shown} shown).`,
      }
    : {
        locale: "tr-TR",
        progress: (c, t) => `${c} / ${t} ders`,
        markDone: "Dersi okundu işaretle",
        unmarkDone: "[OKUNDU] İşareti kaldır",
        expandAll: "Tüm çözümleri aç",
        collapseAll: "Tüm çözümleri kapat",
        searchIdle: "Tüm 10 ders + 2 ek içinde anlık arama.",
        searchNone: (q) => `"${q}" için sonuç bulunamadı.`,
        searchHits: (all, shown) => `${all} eşleşme (${shown} gösteriliyor).`,
      };

  const sidebar = document.getElementById("sidebar");
  const menuBtn = document.getElementById("menu-toggle");
  const backdrop = document.getElementById("drawer-backdrop");
  const searchInput = document.getElementById("topic-search");
  const searchStatus = document.getElementById("search-status");
  const searchResults = document.getElementById("search-results");
  const toggleAllBtn = document.getElementById("toggle-all-details");
  const progressText = document.getElementById("progress-text");
  const progressFill = document.getElementById("progress-fill");

  const tocLinks = Array.from(document.querySelectorAll(".toc-link"));
  const allDetails = Array.from(document.querySelectorAll("main details"));
  const doneButtons = Array.from(document.querySelectorAll("[data-mark-done]"));

  function readDoneSet() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed) : new Set();
    } catch {
      return new Set();
    }
  }

  function writeDoneSet(set) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // file:// or restricted storage fallback
    }
  }

  const doneSet = readDoneSet();

  function renderProgress() {
    const completed = Array.from(doneSet).filter((id) => id.startsWith("ders-")).length;
    const pct = Math.min(100, Math.round((completed / TOTAL_LESSONS) * 100));

    if (progressText) {
      progressText.textContent = UI.progress(completed, TOTAL_LESSONS);
    }
    if (progressFill) {
      progressFill.style.setProperty("--progress-pct", `${pct}%`);
    }

    for (const btn of doneButtons) {
      const id = btn.getAttribute("data-mark-done");
      const isDone = doneSet.has(id);
      btn.setAttribute("aria-pressed", String(isDone));
      btn.classList.toggle("is-done", isDone);
      btn.textContent = isDone ? UI.unmarkDone : UI.markDone;
    }

    for (const link of tocLinks) {
      const id = link.getAttribute("data-nav-id");
      const check = link.querySelector(".toc-check");
      if (check && id) {
        check.textContent = doneSet.has(id) ? "✓" : "";
      }
    }
  }

  for (const btn of doneButtons) {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-mark-done");
      if (!id) return;
      if (doneSet.has(id)) {
        doneSet.delete(id);
      } else {
        doneSet.add(id);
      }
      writeDoneSet(doneSet);
      renderProgress();
    });
  }

  function setDrawerOpen(open) {
    if (!sidebar || !menuBtn || !backdrop) return;
    sidebar.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    backdrop.hidden = !open;
    if (open) {
      searchInput?.focus();
    }
  }

  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      const isOpen = sidebar?.classList.contains("is-open");
      setDrawerOpen(!isOpen);
    });
  }

  if (backdrop) {
    backdrop.addEventListener("click", () => setDrawerOpen(false));
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sidebar?.classList.contains("is-open")) {
      setDrawerOpen(false);
      menuBtn?.focus();
    }
  });

  function syncToggleAllState() {
    if (!toggleAllBtn) return;
    if (allDetails.length === 0) {
      toggleAllBtn.hidden = true;
      return;
    }
    const everyOpen = allDetails.every((d) => d.open);
    toggleAllBtn.setAttribute("aria-expanded", String(everyOpen));
    toggleAllBtn.textContent = everyOpen ? UI.collapseAll : UI.expandAll;
  }

  if (toggleAllBtn) {
    toggleAllBtn.addEventListener("click", () => {
      const expand = toggleAllBtn.getAttribute("aria-expanded") !== "true";
      for (const d of allDetails) {
        d.open = expand;
      }
      syncToggleAllState();
    });
  }

  document.addEventListener(
    "toggle",
    (event) => {
      if (event.target instanceof HTMLDetailsElement) {
        syncToggleAllState();
      }
    },
    { capture: true }
  );

  function normalize(text) {
    return (text || "")
      .toLocaleLowerCase(UI.locale)
      .replace(/\s+/g, " ")
      .trim();
  }

  function makeSnippet(text, query) {
    const lower = normalize(text);
    const idx = lower.indexOf(query);
    if (idx < 0) return text.slice(0, 110) + (text.length > 110 ? "…" : "");
    const start = Math.max(0, idx - 36);
    const end = Math.min(text.length, idx + query.length + 74);
    return (start > 0 ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
  }

  let searchTimer = null;
  if (searchInput && searchResults) {
    searchInput.addEventListener("input", () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(() => {
        const raw = searchInput.value.trim();
        const q = normalize(raw);
        searchResults.textContent = "";

        if (!q || q.length < 2) {
          searchResults.hidden = true;
          if (searchStatus) searchStatus.textContent = UI.searchIdle;
          return;
        }

        const index = Array.isArray(window.TESSERACT_SEARCH_INDEX)
          ? window.TESSERACT_SEARCH_INDEX
          : [];
        const tokens = q.split(" ").filter(Boolean);
        const matches = [];

        for (const entry of index) {
          const hay = normalize(`${entry.code} ${entry.title} ${entry.section} ${entry.text}`);
          if (tokens.every((tok) => hay.includes(tok))) {
            matches.push(entry);
          }
        }

        if (matches.length === 0) {
          searchResults.hidden = true;
          if (searchStatus) searchStatus.textContent = UI.searchNone(raw);
          return;
        }

        const shown = matches.slice(0, 12);
        for (const item of shown) {
          const li = document.createElement("li");
          const a = document.createElement("a");
          a.href = item.href;

          const meta = document.createElement("span");
          meta.className = "search-res-meta";
          meta.textContent = `${item.code} · ${item.section}`;

          const title = document.createElement("span");
          title.className = "search-res-title";
          title.textContent = item.title;

          const snippet = document.createElement("span");
          snippet.className = "search-res-snippet";
          snippet.textContent = makeSnippet(item.text, tokens[0]);

          a.append(meta, title, snippet);
          li.append(a);
          searchResults.append(li);
        }

        searchResults.hidden = false;
        if (searchStatus) searchStatus.textContent = UI.searchHits(matches.length, shown.length);
      }, 120);
    });
  }

  renderProgress();
  syncToggleAllState();
})();
