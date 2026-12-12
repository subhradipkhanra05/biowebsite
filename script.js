// =========================================================
// 1. DEFAULT EMPTY CLASS 11 BIOLOGY CHAPTERS (No study content)
// =========================================================
const DEFAULT_CHAPTERS = [
  { number: 1, title: "The Living World" },
  { number: 2, title: "Biological Classification" },
  { number: 3, title: "Plant Kingdom" },
  { number: 4, title: "Animal Kingdom" },
  { number: 5, title: "Morphology of Flowering Plants" },
  { number: 6, title: "Anatomy of Flowering Plants" },
  { number: 7, title: "Structural Organisation in Animals" },
  { number: 8, title: "Cell: The Unit of Life" },
  { number: 9, title: "Biomolecules" },
  { number: 10, title: "Cell Cycle and Cell Division" },
  { number: 11, title: "Photosynthesis in Higher Plants" },
  { number: 12, title: "Respiration in Plants" },
  { number: 13, title: "Plant Growth and Development" },
  { number: 14, title: "Breathing and Exchange of Gases" },
  { number: 15, title: "Body Fluids and Circulation" },
  { number: 16, title: "Excretory Products and their Elimination" },
  { number: 17, title: "Locomotion and Movement" },
  { number: 18, title: "Neural Control and Coordination" },
  { number: 19, title: "Chemical Coordination and Integration" }
];

// =========================================================
// 2. INDEXEDDB LOCAL STORAGE ENGINE (Stores PDFs, Images, Chapters, Notes)
// =========================================================
const DB_NAME = "BioVaultClass11DB";
const DB_VERSION = 1;
let db = null;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains("chapters")) {
        database.createObjectStore("chapters", { keyPath: "id", autoIncrement: true });
      }
      if (!database.objectStoreNames.contains("materials")) {
        const matStore = database.createObjectStore("materials", { keyPath: "id", autoIncrement: true });
        matStore.createIndex("chapterId", "chapterId", { unique: false });
      }
      if (!database.objectStoreNames.contains("notes")) {
        database.createObjectStore("notes", { keyPath: "id", autoIncrement: true });
      }
    };

    request.onsuccess = (event) => {
      db = event.target.result;
      resolve(db);
    };

    request.onerror = (event) => reject(event.target.error);
  });
}

function dbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbPut(storeName, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).put(item);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function dbDelete(storeName, id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const req = tx.objectStore(storeName).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// =========================================================
// 3. APP STATE & HELPERS
// =========================================================
let state = {
  chapters: [],
  materials: [],
  notes: [],
  activeView: "dashboard",
  activeChapterId: null,
  previewUrl: null
};

function escapeHTML(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

function formatSize(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function formatDate(timestamp) {
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function getChapterName(chapterId) {
  const ch = state.chapters.find((c) => c.id === chapterId);
  return ch ? `Ch ${ch.number}: ${ch.title}` : "General";
}

// =========================================================
// 4. INITIALIZATION
// =========================================================
async function initApp() {
  initTheme();
  await openDatabase();

  let existingChapters = await dbGetAll("chapters");
  if (existingChapters.length === 0) {
    for (const ch of DEFAULT_CHAPTERS) {
      await dbPut("chapters", {
        number: ch.number,
        title: ch.title,
        completed: false,
        createdAt: Date.now()
      });
    }
  }

  await refreshData();
  bindEvents();
}

async function refreshData() {
  const [chapters, materials, notes] = await Promise.all([
    dbGetAll("chapters"),
    dbGetAll("materials"),
    dbGetAll("notes")
  ]);

  state.chapters = chapters.sort((a, b) => a.number - b.number);
  state.materials = materials.sort((a, b) => b.uploadedAt - a.uploadedAt);
  state.notes = notes.sort((a, b) => b.updatedAt - a.updatedAt);

  renderSidebarStats();
  renderCurrentView();
}

// =========================================================
// 5. THEME & NAVIGATION
// =========================================================
function initTheme() {
  const saved = localStorage.getItem("biovault_theme") || "light";
  document.documentElement.setAttribute("data-theme", saved);
  document.getElementById("theme-toggle-btn").textContent = saved === "dark" ? "☀️" : "🌙";
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("biovault_theme", next);
  document.getElementById("theme-toggle-btn").textContent = next === "dark" ? "☀️" : "🌙";
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`view-${viewName}`).classList.add("active");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    const isMatch = btn.dataset.view === viewName || (viewName === "chapter-detail" && btn.dataset.view === "chapters");
    btn.classList.toggle("active", isMatch);
  });

  toggleMobileSidebar(false);
  renderCurrentView();
}

function toggleMobileSidebar(show) {
  document.getElementById("sidebar").classList.toggle("open", show);
  document.getElementById("sidebar-overlay").classList.toggle("hidden", !show);
}

function renderCurrentView() {
  if (state.activeView === "dashboard") renderDashboard();
  else if (state.activeView === "chapters") renderChaptersGrid();
  else if (state.activeView === "chapter-detail") renderChapterDetail();
  else if (state.activeView === "bookmarks") renderBookmarks();
  else if (state.activeView === "notes") renderNotes();
  else if (state.activeView === "search") renderSearchResults();
}

// =========================================================
// 6. RENDERING VIEWS
// =========================================================
function renderSidebarStats() {
  const total = state.chapters.length;
  const completed = state.chapters.filter((c) => c.completed).length;
  const percent = total ? Math.round((completed / total) * 100) : 0;

  document.getElementById("sidebar-progress-text").textContent = `${percent}%`;
  document.getElementById("sidebar-progress-bar").style.width = `${percent}%`;
  document.getElementById("sidebar-storage-info").textContent =
    `${state.materials.length} material${state.materials.length === 1 ? "" : "s"} saved locally`;
}

function renderDashboard() {
  const totalCh = state.chapters.length;
  const completedCh = state.chapters.filter((c) => c.completed).length;
  const percent = totalCh ? Math.round((completedCh / totalCh) * 100) : 0;
  const bookmarksCount = state.materials.filter((m) => m.bookmarked).length;

  document.getElementById("stat-completed").textContent = `${completedCh} / ${totalCh}`;
  document.getElementById("stat-materials").textContent = state.materials.length;
  document.getElementById("stat-bookmarks").textContent = bookmarksCount;
  document.getElementById("stat-notes").textContent = state.notes.length;

  document.getElementById("dashboard-progress-percent").textContent = `${percent}% Completed`;
  document.getElementById("dashboard-progress-bar").style.width = `${percent}%`;

  // Recently Uploaded Materials
  const recentContainer = document.getElementById("recent-materials-list");
  const recent = state.materials.slice(0, 5);
  if (recent.length === 0) {
    recentContainer.innerHTML = `<p class="subtitle">No materials uploaded yet. Click "+ Upload Material" to add PDFs or diagrams.</p>`;
  } else {
    recentContainer.innerHTML = recent
      .map(
        (m) => `
      <div class="recent-item">
        <div class="recent-info">
          <strong>${escapeHTML(m.name)}</strong>
          <small>${escapeHTML(getChapterName(m.chapterId))} • ${formatSize(m.size)}</small>
        </div>
        <button class="mini-btn" onclick="openPreview(${m.id})">View</button>
      </div>`
      )
      .join("");
  }

  // Quick Access Chapters
  const quickContainer = document.getElementById("quick-chapters-list");
  const topChapters = state.chapters.slice(0, 6);
  quickContainer.innerHTML = topChapters
    .map((ch) => {
      const count = state.materials.filter((m) => m.chapterId === ch.id).length;
      return `
      <div class="quick-chapter-row" onclick="openChapterDetail(${ch.id})">
        <span>${ch.completed ? "✅" : "📖"} Ch ${ch.number}: ${escapeHTML(ch.title)}</span>
        <span class="badge-green">${count} files</span>
      </div>`;
    })
    .join("");
}

function renderChaptersGrid() {
  const grid = document.getElementById("chapters-grid");
  if (state.chapters.length === 0) {
    grid.innerHTML = `<div class="empty-box">No chapters yet. Click "+ Add Chapter" to create one.</div>`;
    return;
  }

  grid.innerHTML = state.chapters
    .map((ch) => {
      const count = state.materials.filter((m) => m.chapterId === ch.id).length;
      return `
      <div class="chapter-card ${ch.completed ? "completed" : ""}">
        <div>
          <div class="chapter-top">
            <span class="badge-green">Chapter ${ch.number}</span>
            <label title="Mark completed">
              <input type="checkbox" ${ch.completed ? "checked" : ""} onchange="toggleChapterComplete(${ch.id}, this.checked)" />
            </label>
          </div>
          <h3 class="chapter-title" onclick="openChapterDetail(${ch.id})">${escapeHTML(ch.title)}</h3>
          <p class="subtitle" style="margin-top:4px;">${count} uploaded file${count === 1 ? "" : "s"}</p>
        </div>
        <div class="chapter-footer">
          <button class="text-btn" onclick="openChapterDetail(${ch.id})">Open Chapter →</button>
          <div class="chapter-actions">
            <button class="mini-btn" onclick="openEditChapterModal(${ch.id})">Edit</button>
            <button class="mini-btn danger" onclick="deleteChapter(${ch.id})">Delete</button>
          </div>
        </div>
      </div>`;
    })
    .join("");
}

function openChapterDetail(chapterId) {
  state.activeChapterId = chapterId;
  document.getElementById("topic-filter").value = "all";
  document.getElementById("type-filter").value = "all";
  switchView("chapter-detail");
}

function renderChapterDetail() {
  const chapter = state.chapters.find((c) => c.id === state.activeChapterId);
  if (!chapter) return switchView("chapters");

  const chapterMaterials = state.materials.filter((m) => m.chapterId === chapter.id);

  document.getElementById("detail-chapter-num").textContent = `Chapter ${chapter.number}`;
  document.getElementById("detail-chapter-title").textContent = chapter.title;
  document.getElementById("detail-chapter-meta").textContent =
    `${chapterMaterials.length} material${chapterMaterials.length === 1 ? "" : "s"} uploaded`;
  document.getElementById("detail-complete-checkbox").checked = !!chapter.completed;

  // Populate Topic Filter
  const topicSelect = document.getElementById("topic-filter");
  const currentTopic = topicSelect.value;
  const topics = [...new Set(chapterMaterials.map((m) => m.topic).filter(Boolean))].sort();

  topicSelect.innerHTML = `<option value="all">All Topics</option>` +
    topics.map((t) => `<option value="${escapeHTML(t)}">${escapeHTML(t)}</option>`).join("");
  if (topics.includes(currentTopic)) topicSelect.value = currentTopic;

  const selectedTopic = topicSelect.value;
  const selectedType = document.getElementById("type-filter").value;

  const filtered = chapterMaterials.filter((m) => {
    const matchTopic = selectedTopic === "all" || m.topic === selectedTopic;
    const isPdf = m.type === "application/pdf";
    const matchType =
      selectedType === "all" ||
      (selectedType === "pdf" && isPdf) ||
      (selectedType === "image" && !isPdf);
    return matchTopic && matchType;
  });

  renderMaterialCards("chapter-materials-grid", filtered, "No files uploaded in this chapter yet.");
}

function renderMaterialCards(containerId, list, emptyMsg) {
  const container = document.getElementById(containerId);
  if (list.length === 0) {
    container.innerHTML = `<div class="empty-box">${emptyMsg}</div>`;
    return;
  }

  container.innerHTML = list
    .map((m) => {
      const isPdf = m.type === "application/pdf";
      return `
      <div class="material-card">
        <div class="material-head">
          <span class="file-type-tag">${isPdf ? "PDF" : "IMAGE"}</span>
          <button class="bookmark-btn ${m.bookmarked ? "active" : ""}" onclick="toggleBookmark(${m.id})" title="Bookmark">⭐</button>
        </div>
        <div class="material-name">${escapeHTML(m.name)}</div>
        <div class="material-meta">
          ${m.topic ? `<span class="topic-pill">${escapeHTML(m.topic)}</span>` : ""}
          <span>${formatSize(m.size)}</span>
          <span>• ${formatDate(m.uploadedAt)}</span>
        </div>
        <small class="subtitle">${escapeHTML(getChapterName(m.chapterId))}</small>
        <div class="material-btns">
          <button class="btn btn-primary" onclick="openPreview(${m.id})">View</button>
          <button class="btn btn-outline" onclick="downloadMaterial(${m.id})">Download</button>
          <button class="btn btn-danger-soft" onclick="deleteMaterial(${m.id})">Delete</button>
        </div>
      </div>`;
    })
    .join("");
}

function renderBookmarks() {
  const bookmarked = state.materials.filter((m) => m.bookmarked);
  renderMaterialCards("bookmarks-grid", bookmarked, "No bookmarked materials yet. Click the ⭐ icon on any file to bookmark it.");
}

function renderNotes() {
  const grid = document.getElementById("notes-grid");
  if (state.notes.length === 0) {
    grid.innerHTML = `<div class="empty-box">No personal notes yet. Click "+ New Note" to start writing.</div>`;
    return;
  }

  grid.innerHTML = state.notes
    .map(
      (n) => `
    <div class="note-card">
      <div class="chapter-top">
        <h3>${escapeHTML(n.title)}</h3>
        ${n.chapterId ? `<span class="badge-green">${escapeHTML(getChapterName(n.chapterId))}</span>` : ""}
      </div>
      <div class="note-body">${escapeHTML(n.content)}</div>
      <div class="note-footer">
        <span>Updated ${formatDate(n.updatedAt)}</span>
        <div class="chapter-actions">
          <button class="mini-btn" onclick="openEditNoteModal(${n.id})">Edit</button>
          <button class="mini-btn danger" onclick="deleteNote(${n.id})">Delete</button>
        </div>
      </div>
    </div>`
    )
    .join("");
}

function renderSearchResults() {
  const query = document.getElementById("global-search").value.trim().toLowerCase();
  const matches = state.materials.filter(
    (m) =>
      m.name.toLowerCase().includes(query) ||
      (m.topic && m.topic.toLowerCase().includes(query)) ||
      getChapterName(m.chapterId).toLowerCase().includes(query)
  );

  document.getElementById("search-heading").textContent = `Search Results for "${query}"`;
  document.getElementById("search-subheading").textContent = `${matches.length} matching file${matches.length === 1 ? "" : "s"} found`;
  renderMaterialCards("search-results-grid", matches, "No uploaded materials match your search.");
}

// =========================================================
// 7. CHAPTER CRUD OPERATIONS
// =========================================================
function openAddChapterModal() {
  document.getElementById("chapter-modal-title").textContent = "Add New Chapter";
  document.getElementById("chapter-id-input").value = "";
  const nextNum = state.chapters.length ? Math.max(...state.chapters.map((c) => c.number)) + 1 : 1;
  document.getElementById("chapter-number-input").value = nextNum;
  document.getElementById("chapter-name-input").value = "";
  openModal("chapter-modal");
}

function openEditChapterModal(id) {
  const ch = state.chapters.find((c) => c.id === id);
  if (!ch) return;
  document.getElementById("chapter-modal-title").textContent = "Edit / Rename Chapter";
  document.getElementById("chapter-id-input").value = ch.id;
  document.getElementById("chapter-number-input").value = ch.number;
  document.getElementById("chapter-name-input").value = ch.title;
  openModal("chapter-modal");
}

async function handleChapterSubmit(e) {
  e.preventDefault();
  const idVal = document.getElementById("chapter-id-input").value;
  const number = parseInt(document.getElementById("chapter-number-input").value, 10);
  const title = document.getElementById("chapter-name-input").value.trim();

  if (idVal) {
    const existing = state.chapters.find((c) => c.id === Number(idVal));
    await dbPut("chapters", { ...existing, number, title });
  } else {
    await dbPut("chapters", { number, title, completed: false, createdAt: Date.now() });
  }

  closeModal("chapter-modal");
  await refreshData();
}

async function toggleChapterComplete(id, isCompleted) {
  const ch = state.chapters.find((c) => c.id === id);
  if (!ch) return;
  await dbPut("chapters", { ...ch, completed: isCompleted });
  await refreshData();
}

async function deleteChapter(id) {
  const ch = state.chapters.find((c) => c.id === id);
  if (!ch) return;
  if (!confirm(`Delete "Chapter ${ch.number}: ${ch.title}" and all files uploaded inside it?`)) return;

  const chFiles = state.materials.filter((m) => m.chapterId === id);
  for (const f of chFiles) {
    await dbDelete("materials", f.id);
  }
  await dbDelete("chapters", id);
  if (state.activeChapterId === id) state.activeChapterId = null;
  await refreshData();
}

// =========================================================
// 8. MATERIAL UPLOAD, PREVIEW, DOWNLOAD, BOOKMARK, DELETE
// =========================================================
function openUploadModal(preselectChapterId = null) {
  if (state.chapters.length === 0) {
    alert("Please create at least one chapter first.");
    return;
  }

  const select = document.getElementById("upload-chapter-select");
  select.innerHTML = state.chapters
    .map((c) => `<option value="${c.id}">Ch ${c.number}: ${escapeHTML(c.title)}</option>`)
    .join("");

  if (preselectChapterId) select.value = preselectChapterId;
  document.getElementById("upload-topic-input").value = "";
  document.getElementById("upload-file-input").value = "";
  openModal("upload-modal");
}

async function handleUploadSubmit(e) {
  e.preventDefault();
  const chapterId = Number(document.getElementById("upload-chapter-select").value);
  const topic = document.getElementById("upload-topic-input").value.trim();
  const files = document.getElementById("upload-file-input").files;

  if (!files.length) return;

  for (const file of files) {
    await dbPut("materials", {
      chapterId,
      name: file.name,
      topic,
      type: file.type || "application/octet-stream",
      size: file.size,
      blob: file,
      bookmarked: false,
      uploadedAt: Date.now()
    });
  }

  closeModal("upload-modal");
  await refreshData();
}

function openPreview(id) {
  const mat = state.materials.find((m) => m.id === id);
  if (!mat) return;

  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = URL.createObjectURL(mat.blob);

  document.getElementById("preview-title").textContent = mat.name;
  document.getElementById("preview-subtitle").textContent =
    `${getChapterName(mat.chapterId)}${mat.topic ? " • " + mat.topic : ""}`;

  const body = document.getElementById("preview-body");
  if (mat.type === "application/pdf") {
    body.innerHTML = `<iframe src="${state.previewUrl}" title="${escapeHTML(mat.name)}"></iframe>`;
  } else if (mat.type.startsWith("image/")) {
    body.innerHTML = `<img src="${state.previewUrl}" alt="${escapeHTML(mat.name)}" />`;
  } else {
    body.innerHTML = `<p class="subtitle">Preview not supported for this file type. Click Download to open it.</p>`;
  }

  document.getElementById("preview-download-btn").onclick = () => downloadMaterial(id);
  openModal("preview-modal");
}

function closePreview() {
  closeModal("preview-modal");
  document.getElementById("preview-body").innerHTML = "";
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = null;
  }
}

function downloadMaterial(id) {
  const mat = state.materials.find((m) => m.id === id);
  if (!mat) return;
  const url = URL.createObjectURL(mat.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = mat.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function toggleBookmark(id) {
  const mat = state.materials.find((m) => m.id === id);
  if (!mat) return;
  await dbPut("materials", { ...mat, bookmarked: !mat.bookmarked });
  await refreshData();
}

async function deleteMaterial(id) {
  const mat = state.materials.find((m) => m.id === id);
  if (!mat || !confirm(`Delete "${mat.name}"?`)) return;
  await dbDelete("materials", id);
  await refreshData();
}

// =========================================================
// 9. NOTES CRUD OPERATIONS
// =========================================================
function populateNoteChapters(selectedId = "") {
  const select = document.getElementById("note-chapter-select");
  select.innerHTML =
    `<option value="">General Biology Note</option>` +
    state.chapters
      .map((c) => `<option value="${c.id}">Ch ${c.number}: ${escapeHTML(c.title)}</option>`)
      .join("");
  select.value = selectedId || "";
}

function openAddNoteModal() {
  document.getElementById("note-modal-title").textContent = "New Biology Note";
  document.getElementById("note-id-input").value = "";
  document.getElementById("note-title-input").value = "";
  document.getElementById("note-content-input").value = "";
  populateNoteChapters();
  openModal("note-modal");
}

function openEditNoteModal(id) {
  const note = state.notes.find((n) => n.id === id);
  if (!note) return;
  document.getElementById("note-modal-title").textContent = "Edit Biology Note";
  document.getElementById("note-id-input").value = note.id;
  document.getElementById("note-title-input").value = note.title;
  document.getElementById("note-content-input").value = note.content;
  populateNoteChapters(note.chapterId);
  openModal("note-modal");
}

async function handleNoteSubmit(e) {
  e.preventDefault();
  const idVal = document.getElementById("note-id-input").value;
  const title = document.getElementById("note-title-input").value.trim();
  const chapterVal = document.getElementById("note-chapter-select").value;
  const content = document.getElementById("note-content-input").value.trim();

  const noteData = {
    title,
    chapterId: chapterVal ? Number(chapterVal) : null,
    content,
    updatedAt: Date.now()
  };

  if (idVal) noteData.id = Number(idVal);
  await dbPut("notes", noteData);
  closeModal("note-modal");
  await refreshData();
}

async function deleteNote(id) {
  if (!confirm("Delete this note?")) return;
  await dbDelete("notes", id);
  await refreshData();
}

// =========================================================
// 10. MODAL HELPERS & EVENT BINDINGS
// =========================================================
function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function bindEvents() {
  // Navigation
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("view-all-chapters-btn").addEventListener("click", () => switchView("chapters"));
  document.getElementById("back-to-chapters-btn").addEventListener("click", () => switchView("chapters"));

  // Sidebar Mobile
  document.getElementById("open-sidebar-btn").addEventListener("click", () => toggleMobileSidebar(true));
  document.getElementById("close-sidebar-btn").addEventListener("click", () => toggleMobileSidebar(false));
  document.getElementById("sidebar-overlay").addEventListener("click", () => toggleMobileSidebar(false));

  // Theme
  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);

  // Upload triggers
  document.getElementById("quick-upload-btn").addEventListener("click", () => openUploadModal(state.activeChapterId));
  document.getElementById("banner-upload-btn").addEventListener("click", () => openUploadModal());
  document.getElementById("dash-upload-link").addEventListener("click", () => openUploadModal());
  document.getElementById("detail-upload-btn").addEventListener("click", () => openUploadModal(state.activeChapterId));

  // Chapter & Note triggers
  document.getElementById("add-chapter-btn").addEventListener("click", openAddChapterModal);
  document.getElementById("add-note-btn").addEventListener("click", openAddNoteModal);
  document.getElementById("detail-complete-checkbox").addEventListener("change", (e) => {
    toggleChapterComplete(state.activeChapterId, e.target.checked);
  });

  // Filters
  document.getElementById("topic-filter").addEventListener("change", renderChapterDetail);
  document.getElementById("type-filter").addEventListener("change", renderChapterDetail);

  // Forms
  document.getElementById("chapter-form").addEventListener("submit", handleChapterSubmit);
  document.getElementById("upload-form").addEventListener("submit", handleUploadSubmit);
  document.getElementById("note-form").addEventListener("submit", handleNoteSubmit);

  // Close Modals
  document.querySelectorAll(".close-modal").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.target));
  });
  document.getElementById("close-preview-btn").addEventListener("click", closePreview);

  // Global Search
  const searchInput = document.getElementById("global-search");
  const clearSearchBtn = document.getElementById("clear-search-btn");

  searchInput.addEventListener("input", () => {
    const val = searchInput.value.trim();
    clearSearchBtn.classList.toggle("hidden", !val);
    if (val) {
      switchView("search");
    } else if (state.activeView === "search") {
      switchView("dashboard");
    }
  });

  const resetSearch = () => {
    searchInput.value = "";
    clearSearchBtn.classList.add("hidden");
    switchView("dashboard");
  };

  clearSearchBtn.addEventListener("click", resetSearch);
  document.getElementById("exit-search-btn").addEventListener("click", resetSearch);
}

// Start Application
window.addEventListener("DOMContentLoaded", initApp);