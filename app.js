/* =========================================================
   AquaWatch - app.js
   Validation chain | ID + category | Status tracking | Rating (1 reopens, 2-5 closes) | Billing
   Data is saved in the browser (localStorage) so changes survive a refresh.
   ========================================================= */
document.addEventListener("DOMContentLoaded", function () {
  "use strict";

  /* ---------- helpers ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const STATUS = {
    "Registered":         { cls: "bg-secondary",          pct: 25,  step: 0 },
    "Under Verification": { cls: "bg-warning text-dark",  pct: 50,  step: 1 },
    "Resolved":           { cls: "bg-success",            pct: 75,  step: 2 },
    "Closed":             { cls: "bg-primary",            pct: 100, step: 3 },
    "Reopened":           { cls: "bg-danger",             pct: 25,  step: 0 }
  };
  const SEV = { Low: "bg-info text-dark", Medium: "bg-warning text-dark", High: "bg-orange", Critical: "bg-danger" };
  const SEV_RANK = { Low: 1, Medium: 2, High: 3, Critical: 4 };
  const CATS = ["Leakage", "Contamination", "Low Pressure", "Discoloration", "Other"];
  const TAX_RATE = 0.18; // 18% GST
  const STORE_KEY = "aquawatch_v2";
  const RATE_TEXT = ["", "Poor - the report will be reopened", "Fair", "Good", "Very good", "Excellent"];

  const badge = (s) => '<span class="badge ' + (STATUS[s] ? STATUS[s].cls : "bg-secondary") + '">' + esc(s) + "</span>";
  const sevBadge = (s) => '<span class="badge ' + (SEV[s] || "bg-secondary") + '">' + esc(s) + "</span>";
  const isOpen = (r) => ["Registered", "Under Verification", "Reopened"].indexOf(r.status) > -1;
  const isDone = (r) => r.status === "Resolved" || r.status === "Closed";

  /* ---------- data (with saving) ---------- */
  function seedReports() {
    return [
      { id: 1001, cat: "Leakage",       loc: "Gandhipuram",    status: "Under Verification", sev: "High",     litres: 1200, date: "2026-11-02", desc: "Water leaking from the main pipe near the bus stop." },
      { id: 1002, cat: "Contamination", loc: "RS Puram",       status: "Under Verification", sev: "Critical", litres: 0,    date: "2026-11-04", desc: "Tap water has a strong foul smell." },
      { id: 1003, cat: "Low Pressure",  loc: "Peelamedu",      status: "Resolved",           sev: "Medium",   litres: 300,  date: "2026-11-05", desc: "Very weak supply since morning." },
      { id: 1004, cat: "Discoloration", loc: "Saibaba Colony", status: "Registered",         sev: "Low",      litres: 0,    date: "2026-11-08", desc: "Brownish water in the evening supply." },
      { id: 1005, cat: "Leakage",       loc: "Race Course",    status: "Resolved",           sev: "High",     litres: 2500, date: "2026-11-09", desc: "Valve leaking onto the road." },
      { id: 1006, cat: "Contamination", loc: "Ukkadam",        status: "Closed",             sev: "Critical", litres: 0,    date: "2026-11-10", desc: "Cloudy water with particles.", rating: 5 },
      { id: 1007, cat: "Low Pressure",  loc: "Vadavalli",      status: "Registered",         sev: "Medium",   litres: 400,  date: "2026-11-14", desc: "No water reaching the first floor." },
      { id: 1008, cat: "Leakage",       loc: "Town Hall",      status: "Under Verification", sev: "Critical", litres: 3000, date: "2026-11-18", desc: "Burst pipe flooding the street." }
    ];
  }
  let reports = null, activity = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && Array.isArray(saved.reports) && saved.reports.length) { reports = saved.reports; activity = saved.activity || []; }
  } catch (e) { /* storage unavailable, use sample data */ }
  if (!reports) reports = seedReports();
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify({ reports: reports, activity: activity })); } catch (e) {} }
  function logAct(icon, text) { activity.unshift({ t: Date.now(), icon: icon, text: text }); activity = activity.slice(0, 30); }
  function timeAgo(t) {
    const s = Math.floor((Date.now() - t) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + " min ago";
    if (s < 86400) return Math.floor(s / 3600) + " h ago";
    return new Date(t).toLocaleDateString("en-IN");
  }
  function todayStr() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  let logPage = 1, logSort = "new";
  const PAGE_SIZE = 5;
  let statsSeen = false, statTargets = null;

  function categorize(issueType) {
    if (issueType === 1) return "Leakage";
    else if (issueType === 2) return "Contamination";
    else if (issueType === 3) return "Low Pressure";
    else if (issueType === 4) return "Discoloration";
    return "Other";
  }
  function nextId() { return reports.reduce((m, r) => Math.max(m, r.id), 1000) + 1; }

  /* ---------- toast ---------- */
  function toast(text) {
    $("#toastBody").textContent = text;
    bootstrap.Toast.getOrCreateInstance($("#appToast"), { delay: 3500 }).show();
  }

  /* ---------- count-up ---------- */
  function animateTo(el, to, suffix) {
    const from = parseInt(el.dataset.v || "0", 10);
    el.dataset.v = to;
    const t0 = performance.now(), dur = 900;
    (function tick(t) {
      const p = Math.min((t - t0) / dur, 1);
      const v = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      el.textContent = v.toLocaleString("en-IN") + (suffix || "");
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  }
  function applyStats() {
    if (!statsSeen || !statTargets) return;
    animateTo($("#statTotal"), statTargets.total);
    animateTo($("#statResolved"), statTargets.resolved);
    animateTo($("#statLitres"), statTargets.litres);
    animateTo($("#statRate"), statTargets.rate, "%");
  }

  /* ---------- renderers ---------- */
  function renderHero() {
    const r = reports.reduce((a, b) => (b.id > a.id ? b : a));
    $("#heroCat").textContent = r.cat;
    $("#heroLoc").textContent = r.loc;
    $("#heroId").textContent = "#" + r.id;
    $("#heroBadge").innerHTML = badge(r.status);
    $("#heroProg").style.width = STATUS[r.status].pct + "%";
  }
  function renderStats() {
    const done = reports.filter(isDone);
    statTargets = {
      total: reports.length,
      resolved: done.length,
      litres: done.reduce((s, r) => s + (r.litres || 0), 0),
      rate: reports.length ? Math.round(done.length * 100 / reports.length) : 0
    };
    applyStats();
  }
  function sortedFiltered() {
    const c = $("#logCat").value, s = $("#logStatus").value;
    let list = reports.filter((r) => (c === "All" || r.cat === c) && (s === "All" || r.status === s));
    if (logSort === "new") list.sort((a, b) => b.id - a.id);
    else if (logSort === "old") list.sort((a, b) => a.id - b.id);
    else list.sort((a, b) => SEV_RANK[b.sev] - SEV_RANK[a.sev] || b.id - a.id);
    return list;
  }
  function renderLog() {
    const list = sortedFiltered();
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (logPage > pages) logPage = pages;
    const slice = list.slice((logPage - 1) * PAGE_SIZE, logPage * PAGE_SIZE);
    $("#logBody").innerHTML = slice.length ? slice.map((r) =>
      "<tr><td><strong>" + r.id + "</strong></td><td>" + esc(r.cat) + "</td><td>" + esc(r.loc) + "</td><td>" + sevBadge(r.sev) + "</td><td>" + badge(r.status) +
      '</td><td class="text-end text-nowrap"><button class="btn btn-sm btn-outline-secondary me-1" data-detail="' + r.id + '" title="Details"><i class="bi bi-eye"></i></button>' +
      '<button class="btn btn-sm btn-outline-info me-1" data-track="' + r.id + '" title="Track"><i class="bi bi-geo"></i></button>' +
      '<button class="btn btn-sm btn-outline-primary" data-update="' + r.id + '"><i class="bi bi-pencil-square"></i> Update</button></td></tr>'
    ).join("") : '<tr><td colspan="6" class="text-center text-muted py-4">No reports match the selected filters.</td></tr>';
    $("#logCount").textContent = list.length + " report" + (list.length === 1 ? "" : "s");
    let p = '<li class="page-item ' + (logPage === 1 ? "disabled" : "") + '"><a class="page-link" href="#" data-page="' + (logPage - 1) + '">&laquo;</a></li>';
    for (let i = 1; i <= pages; i++) p += '<li class="page-item ' + (i === logPage ? "active" : "") + '"><a class="page-link" href="#" data-page="' + i + '">' + i + "</a></li>";
    p += '<li class="page-item ' + (logPage === pages ? "disabled" : "") + '"><a class="page-link" href="#" data-page="' + (logPage + 1) + '">&raquo;</a></li>';
    $("#logPager").innerHTML = p;
  }
  function renderDashboard() {
    const n = reports.length;
    const count = (s) => reports.filter((r) => r.status === s).length;
    $("#dTotal").textContent = n;
    $("#dOpen").textContent = reports.filter(isOpen).length;
    $("#dResolved").textContent = count("Resolved");
    $("#dClosed").textContent = count("Closed") + " / " + count("Reopened");
    const rated = reports.filter((r) => r.rating);
    $("#dAvg").textContent = rated.length ? (rated.reduce((s, r) => s + r.rating, 0) / rated.length).toFixed(1) + " \u2605" : "-";
    $("#dLitres").textContent = reports.filter(isDone).reduce((s, r) => s + (r.litres || 0), 0).toLocaleString("en-IN");
    const pct = n ? Math.round(reports.filter(isDone).length * 100 / n) : 0;
    $("#dProg").style.width = pct + "%"; $("#dProg").textContent = pct + "%";
    const colors = ["bg-primary", "bg-danger", "bg-warning", "bg-info", "bg-secondary"];
    $("#dCats").innerHTML = CATS.map((c, i) => {
      const k = reports.filter((r) => r.cat === c).length;
      const w = n ? Math.round(k * 100 / n) : 0;
      return '<li class="list-group-item"><div class="d-flex justify-content-between align-items-center"><span>' + c + '</span><span class="badge ' + colors[i] + (i === 2 || i === 3 ? " text-dark" : "") + '">' + k + '</span></div><div class="progress mini-bar"><div class="progress-bar ' + colors[i] + '" style="width:' + w + '%"></div></div></li>';
    }).join("");
    const q = reports.filter(isOpen).sort((a, b) => SEV_RANK[b.sev] - SEV_RANK[a.sev] || a.id - b.id).slice(0, 6);
    $("#dPriority").innerHTML = q.length ? q.map((r) =>
      '<li class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2"><div>' + sevBadge(r.sev) +
      ' <strong class="ms-2">' + esc(r.cat) + '</strong> <span class="text-muted">| ' + esc(r.loc) + " | #" + r.id + "</span></div><div>" + badge(r.status) + "</div></li>"
    ).join("") : '<li class="list-group-item text-muted">No open reports. Great work!</li>';
    $("#dActivity").innerHTML = activity.length ? activity.slice(0, 8).map((a) =>
      '<li class="list-group-item d-flex justify-content-between align-items-center gap-2"><span><i class="bi ' + esc(a.icon) + ' text-primary me-2"></i>' + esc(a.text) + '</span><small class="text-muted text-nowrap">' + timeAgo(a.t) + "</small></li>"
    ).join("") : '<li class="list-group-item text-muted">New reports, status updates and ratings will appear here.</li>';
  }
  function renderRateChips() {
    const waiting = reports.filter((r) => r.status === "Resolved").sort((a, b) => a.id - b.id);
    $("#rateChips").innerHTML = waiting.length
      ? '<span class="small text-muted me-1">Waiting for your rating:</span>' + waiting.map((r) => '<button type="button" class="btn btn-sm btn-outline-success rounded-pill" data-pickrate="' + r.id + '">#' + r.id + " " + esc(r.cat) + "</button>").join("")
      : '<span class="small text-muted">No resolved reports are waiting for a rating right now.</span>';
  }
  function renderAll() { renderHero(); renderStats(); renderLog(); renderDashboard(); renderRateChips(); }

  /* ---------- tracking + search ---------- */
  const STEPS = [["Registered", "bi-clipboard-check"], ["Under Verification", "bi-patch-check"], ["Resolved", "bi-tools"], ["Closed", "bi-star-fill"]];
  function showTracker(r) {
    const out = $("#trackResult");
    const cur = STATUS[r.status].step;
    const tracker = STEPS.map((s, i) =>
      '<div class="step ' + (i < cur ? "done" : i === cur ? "active" : "") + '"><div class="dot"><i class="bi ' + s[1] + '"></i></div>' + s[0] + "</div>").join("");
    const hist = [{ text: "Report registered", when: r.date }].concat((r.history || []).map((h) => ({ text: h.text, when: new Date(h.t).toLocaleString("en-IN") })));
    out.innerHTML =
      '<div class="card border-0 bg-light"><div class="card-body p-4">' +
      '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2"><h4 class="mb-0">Report #' + r.id + "</h4>" + badge(r.status) + "</div>" +
      '<p class="mb-1"><strong>' + esc(r.cat) + "</strong> | " + esc(r.loc) + " | " + sevBadge(r.sev) + "</p>" +
      '<p class="text-muted small mb-2">Noticed on ' + esc(r.date) + " | Estimated loss: " + (r.litres || 0) + " litres/day" + (r.name ? " | Reported by " + esc(r.name) : "") + "</p>" +
      '<div class="tracker">' + tracker + "</div>" +
      (r.status === "Reopened" ? '<div class="alert alert-danger mt-3 mb-0">This report was reopened after a low rating and is back in the verification queue.</div>' : "") +
      (r.status === "Resolved" ? '<div class="alert alert-success mt-3 mb-0 d-flex flex-wrap justify-content-between align-items-center gap-2"><span>Repair complete. Please rate the resolution.</span><button class="btn btn-success btn-sm" data-rate="' + r.id + '"><i class="bi bi-star me-1"></i>Rate this repair</button></div>' : "") +
      (r.rating ? '<p class="mt-3 mb-0">Your rating: <span class="text-warning">' + "&#9733;".repeat(r.rating) + "</span> (" + r.rating + "/5)</p>" : "") +
      '<h6 class="mt-4 mb-2 text-muted">Updates</h6><ul class="list-unstyled small mb-0">' +
      hist.map((h) => '<li class="mb-1"><i class="bi bi-dot"></i>' + esc(h.text) + ' <span class="text-muted">| ' + esc(h.when) + "</span></li>").join("") +
      "</ul></div></div>";
  }
  function searchReports(raw) {
    const out = $("#trackResult");
    let q = raw.trim().replace(/^#/, "").replace(/^aw[-\s]?/i, "").trim();
    if (!q) { out.innerHTML = '<p class="text-muted mb-0">Enter a Report ID, or search by location, category, name or phone number.</p>'; return; }
    if (/^\d+$/.test(q)) {
      const exact = reports.find((x) => x.id === parseInt(q, 10));
      if (exact) { showTracker(exact); return; }
    }
    const lq = q.toLowerCase();
    const hits = reports.filter((r) =>
      String(r.id).indexOf(lq) > -1 || (r.cat + " " + r.loc + " " + r.status + " " + r.sev + " " + (r.name || "") + " " + (r.phone || "") + " " + (r.desc || "")).toLowerCase().indexOf(lq) > -1
    ).sort((a, b) => b.id - a.id);
    if (!hits.length) {
      out.innerHTML = '<div class="alert alert-danger mb-0"><i class="bi bi-exclamation-octagon me-2"></i>Report not found for "' + esc(raw.trim()) + '". Check the ID or try a location or category.</div>';
      return;
    }
    if (hits.length === 1) { showTracker(hits[0]); return; }
    out.innerHTML = '<p class="text-muted small mb-2">' + hits.length + ' reports match. Choose one to see its progress:</p><div class="list-group">' +
      hits.map((r) => '<button type="button" class="list-group-item list-group-item-action d-flex flex-wrap justify-content-between align-items-center gap-2" data-track="' + r.id + '"><span><strong>#' + r.id + "</strong> " + esc(r.cat) + ' <span class="text-muted">| ' + esc(r.loc) + "</span></span><span>" + sevBadge(r.sev) + " " + badge(r.status) + "</span></button>").join("") + "</div>";
  }
  $("#trackForm").addEventListener("submit", function (e) { e.preventDefault(); searchReports($("#tId").value); });
  $("#tId").addEventListener("input", function () { searchReports(this.value); });
  $("#tClear").addEventListener("click", function () {
    $("#tId").value = "";
    $("#trackResult").innerHTML = '<p class="text-muted mb-0">Enter a Report ID, or search by location, category, name or phone number.</p>';
    $("#tId").focus();
  });
  function openTrack(id) {
    const r = reports.find((x) => x.id === id);
    bootstrap.Tab.getOrCreateInstance($("#tabTrackBtn")).show();
    $("#tId").value = id;
    if (r) showTracker(r);
    $("#track").scrollIntoView({ behavior: "smooth" });
  }
  function openRate(id) {
    bootstrap.Tab.getOrCreateInstance($("#tabRateBtn")).show();
    $("#rateId").value = id;
    $("#rateMsg").className = "d-none";
    $("#track").scrollIntoView({ behavior: "smooth" });
  }

  /* ---------- log controls + global clicks ---------- */
  $("#logCat").addEventListener("change", () => { logPage = 1; renderLog(); });
  $("#logStatus").addEventListener("change", () => { logPage = 1; renderLog(); });
  const sortNames = { new: "Newest", old: "Oldest", sev: "Severity" };
  document.addEventListener("click", function (e) {
    const s = e.target.closest("[data-sort]");
    if (s) { e.preventDefault(); logSort = s.dataset.sort; $("#sortLabel").textContent = "Sort: " + sortNames[logSort]; logPage = 1; renderLog(); return; }
    const pg = e.target.closest("[data-page]");
    if (pg) { e.preventDefault(); const p = parseInt(pg.dataset.page, 10); if (p >= 1) { logPage = p; renderLog(); } return; }
    const tr = e.target.closest("[data-track]");
    if (tr) { openTrack(parseInt(tr.dataset.track, 10)); return; }
    const rt = e.target.closest("[data-rate]");
    if (rt) { openRate(parseInt(rt.dataset.rate, 10)); return; }
    const pr = e.target.closest("[data-pickrate]");
    if (pr) { $("#rateId").value = pr.dataset.pickrate; $("#rateMsg").className = "d-none"; return; }
    const up = e.target.closest("[data-update]");
    if (up) {
      const r = reports.find((x) => x.id === parseInt(up.dataset.update, 10));
      $("#stId").value = r.id;
      $("#stSel").value = ["Registered", "Under Verification", "Resolved"].indexOf(r.status) > -1 ? r.status : "Resolved";
      $("#stNote").value = "";
      bootstrap.Modal.getOrCreateInstance($("#statusModal")).show();
      return;
    }
    const dt = e.target.closest("[data-detail]");
    if (dt) {
      const r = reports.find((x) => x.id === parseInt(dt.dataset.detail, 10));
      $("#dmTitle").textContent = r.cat + " | Report #" + r.id;
      $("#dmBody").innerHTML = "<p><strong>Location:</strong> " + esc(r.loc) + "</p><p><strong>Severity:</strong> " + sevBadge(r.sev) +
        "</p><p><strong>Status:</strong> " + badge(r.status) + "</p><p><strong>Date noticed:</strong> " + esc(r.date) +
        "</p><p><strong>Water loss:</strong> " + (r.litres || 0) + " litres/day</p>" + (r.name ? "<p><strong>Reported by:</strong> " + esc(r.name) + "</p>" : "") +
        (r.rating ? "<p><strong>Rating:</strong> " + r.rating + "/5</p>" : "") + '<p class="mb-0"><strong>Description:</strong> ' + esc(r.desc || "-") + "</p>";
      bootstrap.Modal.getOrCreateInstance($("#detailModal")).show();
      return;
    }
    const tab = e.target.closest("[data-tab]");
    if (tab) { bootstrap.Tab.getOrCreateInstance($(tab.dataset.tab)).show(); }
  });

  /* ---------- status update ---------- */
  $("#stSave").addEventListener("click", function () {
    const r = reports.find((x) => x.id === parseInt($("#stId").value, 10));
    if (!r) return;
    const note = $("#stNote").value.trim();
    r.status = $("#stSel").value;
    if (r.status !== "Resolved") delete r.rating;
    (r.history = r.history || []).push({ t: Date.now(), text: "Status changed to " + r.status + (note ? ": " + note : "") });
    logAct("bi-pencil-square", "Report #" + r.id + " moved to " + r.status);
    save();
    bootstrap.Modal.getInstance($("#statusModal")).hide();
    renderAll();
    toast("Report #" + r.id + " is now " + r.status + ". The citizen has been notified.");
  });

  /* ---------- report form ---------- */
  const form = $("#reportForm");
  const FIELDS = [["rName", "Full name"], ["rPhone", "Mobile number"], ["rEmail", "Email"], ["rPin", "Pincode"], ["rType", "Issue type"],
                  ["rDate", "Date noticed"], ["rLitres", "Water loss"], ["rLoc", "Location"], ["rMap", "Map link"], ["rDesc", "Description"], ["rTerms", "Confirmation tick box"]];
  $("#rDate").max = todayStr();
  $("#rDate").defaultValue = todayStr();
  $("#rDate").value = todayStr();

  [["rName", 50], ["rLoc", 100], ["rDesc", 300]].forEach(function (p) {
    const el = $("#" + p[0]);
    el.addEventListener("input", function () {
      el.setCustomValidity(el.value.length && el.value.trim() === "" ? "Please enter text, not only spaces." : "");
    });
  });
  ["rPhone", "rPin"].forEach(function (id) {
    $("#" + id).addEventListener("input", function () { this.value = this.value.replace(/\D/g, ""); });
  });
  $("#rDesc").addEventListener("input", () => { $("#descCount").textContent = $("#rDesc").value.length; });
  $("#rPhoto").addEventListener("change", function () {
    const f = this.files[0], img = $("#photoPreview");
    if (f) {
      const fr = new FileReader();
      fr.onload = (ev) => { img.src = ev.target.result; img.classList.remove("d-none"); };
      fr.readAsDataURL(f);
    } else { img.classList.add("d-none"); }
  });
  $$(".btn-pick").forEach((b) => b.addEventListener("click", function () {
    $("#rType").value = this.dataset.type;
    $("#report").scrollIntoView({ behavior: "smooth" });
    setTimeout(() => $("#rName").focus({ preventScroll: true }), 700);
  }));
  function clearFormState() {
    form.classList.remove("was-validated");
    ["rName", "rLoc", "rDesc"].forEach((id) => $("#" + id).setCustomValidity(""));
    const img = $("#photoPreview"); img.classList.add("d-none"); img.removeAttribute("src");
    $("#descCount").textContent = "0";
    $("#formAlert").className = "d-none"; $("#formAlert").textContent = "";
    $("#sevErr").classList.add("d-none");
  }
  form.addEventListener("reset", clearFormState);
  $("#formReset").addEventListener("click", function () {
    form.reset();           // clears every field and the severity choice
    clearFormState();
    $("#rName").focus({ preventScroll: true });
    toast("Form cleared.");
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    form.classList.add("was-validated");
    const sev = form.querySelector('input[name="severity"]:checked');
    $("#sevErr").classList.toggle("d-none", !!sev);
    const box = $("#formAlert");
    const bad = FIELDS.filter((f) => !$("#" + f[0]).checkValidity());
    const missing = bad.map((f) => f[1]);
    if (!sev) missing.push("Severity");
    if (missing.length) {
      box.className = "alert alert-danger";
      box.textContent = "Please fix: " + missing.join(", ") + ".";
      const first = bad.length ? $("#" + bad[0][0]) : $("#sevLow");
      first.scrollIntoView({ behavior: "smooth", block: "center" });
      if (bad.length) first.focus({ preventScroll: true });
      return;
    }
    box.className = "d-none";
    const r = {
      id: nextId(), cat: categorize(parseInt($("#rType").value, 10)), loc: $("#rLoc").value.trim(), status: "Registered",
      sev: sev.value, litres: parseInt($("#rLitres").value, 10) || 0, date: $("#rDate").value, desc: $("#rDesc").value.trim(),
      name: $("#rName").value.trim(), phone: $("#rPhone").value, email: $("#rEmail").value.trim(), pin: $("#rPin").value,
      map: $("#rMap").value.trim(), hasPhoto: $("#rPhoto").files.length > 0
    };
    reports.push(r);
    logAct("bi-plus-circle", "New " + r.cat + " report #" + r.id + " from " + r.loc);
    save();
    $("#smId").textContent = "#" + r.id; $("#smCat").textContent = r.cat;
    $("#smTrack").dataset.id = r.id;
    form.reset(); clearFormState();
    logPage = 1; renderAll();
    bootstrap.Modal.getOrCreateInstance($("#successModal")).show();
  });
  $("#smTrack").addEventListener("click", function () {
    bootstrap.Modal.getInstance($("#successModal")).hide();
    openTrack(parseInt(this.dataset.id, 10));
  });

  /* ---------- rating ---------- */
  $$('input[name="rating"]').forEach((i) => i.addEventListener("change", () => { $("#rateText").textContent = RATE_TEXT[parseInt(i.value, 10)]; }));
  $("#rateForm").addEventListener("submit", function (e) {
    e.preventDefault();
    const box = $("#rateMsg");
    const fail = (t) => { box.className = "alert alert-danger"; box.textContent = t; };
    const id = parseInt($("#rateId").value.replace(/\D/g, ""), 10);
    const chosen = this.querySelector('input[name="rating"]:checked');
    if (isNaN(id)) return fail("Enter a Report ID, or pick one from the list above.");
    const r = reports.find((x) => x.id === id);
    if (!r) return fail("Report #" + id + " was not found.");
    if (r.status === "Closed" && r.rating) return fail("Report #" + id + " is already closed with a rating of " + r.rating + ".");
    if (r.status !== "Resolved") return fail("Report #" + id + " is " + r.status + ". You can rate it only after it is Resolved.");
    if (!chosen) return fail("Please choose a star rating from 1 to 5.");
    const rating = parseInt(chosen.value, 10);
    const finalStatus = rating <= 1 ? "Reopened" : "Closed";
    r.status = finalStatus; r.rating = rating;
    (r.history = r.history || []).push({ t: Date.now(), text: "Rated " + rating + "/5, status " + finalStatus });
    logAct("bi-star-fill", "Report #" + id + " rated " + rating + "/5 (" + finalStatus + ")");
    save();
    this.reset(); $("#rateText").textContent = "";
    renderAll();
    box.className = "alert alert-success";
    box.textContent = "Report ID: " + id + " | Rating: " + rating + " | Final Status: " + finalStatus;
  });

  /* ---------- dashboard reset ---------- */
  $("#dReset").addEventListener("click", function () {
    if (!confirm("Remove all reports you added and restore the sample data?")) return;
    reports = seedReports(); activity = []; save(); logPage = 1;
    $("#trackResult").innerHTML = '<p class="text-muted mb-0">Enter a Report ID, or search by location, category, name or phone number.</p>';
    renderAll(); toast("Sample data restored.");
  });

  /* ---------- billing ---------- */
  function formatMoney(v) { return v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function calculateBill() {
    let subtotal = 0;
    $$("#billTable tbody tr").forEach(function (row) {
      const price = parseFloat(row.children[2].textContent.replace(/[^0-9.]/g, "")) || 0;
      const input = row.querySelector(".qty");
      let q = parseFloat(input.value);
      if (isNaN(q) || q < 0) { q = 0; input.value = 0; }
      const total = price * q; subtotal += total;
      row.querySelector(".item-total").textContent = formatMoney(total);
    });
    const tax = subtotal * TAX_RATE;
    $("#bSub").textContent = formatMoney(subtotal);
    $("#bTax").textContent = formatMoney(tax);
    $("#bTotal").textContent = formatMoney(subtotal + tax);
  }
  $("#bCalc").addEventListener("click", calculateBill);
  $$(".qty").forEach((i) => i.addEventListener("input", calculateBill));

  /* ---------- contact form ---------- */
  $("#contactForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!this.checkValidity()) { this.classList.add("was-validated"); return; }
    $("#msg").innerHTML = '<div class="alert alert-success mb-0">Thanks, ' + esc($("#cName").value.trim()) + "! Your message has been sent.</div>";
    this.reset(); this.classList.remove("was-validated");
  });

  /* ---------- page effects ---------- */
  const nav = $("#mainNav"), back = $("#backTop");
  function onScroll() {
    nav.classList.toggle("scrolled", window.scrollY > 40);
    back.classList.toggle("show", window.scrollY > 500);
  }
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  back.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  $$("#menu .nav-link:not(.dropdown-toggle), #menu .dropdown-item, #menu .btn").forEach((a) => a.addEventListener("click", () => {
    const c = bootstrap.Collapse.getInstance($("#menu"));
    if (c && $("#menu").classList.contains("show")) c.hide();
  }));

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("show"); io.unobserve(en.target); }
    }), { threshold: 0.12 });
    $$(".reveal").forEach((el) => io.observe(el));
    const so = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) { statsSeen = true; applyStats(); so.disconnect(); }
    }, { threshold: 0.3 });
    so.observe($("#stats"));
  } else {
    $$(".reveal").forEach((el) => el.classList.add("show")); statsSeen = true;
  }

  setTimeout(() => { $("#dashLoader").classList.add("d-none"); $("#dashContent").classList.remove("d-none"); }, 900);
  $("#yr").textContent = new Date().getFullYear();

  /* ---------- init ---------- */
  renderAll();
  calculateBill();
});
