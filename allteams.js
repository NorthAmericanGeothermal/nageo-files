// NAGeo Files — "All Teams Files": every Teams team, channel and folder.
// Read-only (browse, preview, download, drag out). Talks to the
// nageo-files-teams-all edge function with the person's NAGeo sign-in.
(function () {
  "use strict";
  var URL_ = SUPABASE_URL + "/functions/v1/nageo-files-teams-all";
  var teams = null, channels = {};   // cached lists
  var trail = [];                    // [{label, team | channel | ref}]
  var rows = [], items = [], token = 0, query = "", timer = null;

  var style = document.createElement("style");
  style.textContent =
    ".at-open{display:flex;align-items:center;gap:8px;width:100%;margin:0 0 10px;padding:10px 12px;border:1.5px solid #5059C9;border-radius:10px;background:#eef0ff;color:#3b43a3;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;}" +
    ".at-panel{flex:1;display:none;flex-direction:column;overflow:hidden;min-width:0;}" +
    ".at-head{padding:16px 20px 10px;border-bottom:1px solid var(--border);}" +
    ".at-title{font-size:18px;font-weight:800;color:#3b43a3;}" +
    ".at-crumbs{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:6px 0 10px;}" +
    ".at-crumbs button{border:0;background:none;color:var(--blue);cursor:pointer;font-family:inherit;font-size:13px;font-weight:600;padding:2px 4px;}" +
    "#atSearch{width:100%;padding:10px 14px;border:1.5px solid var(--border);border-radius:20px;font-family:inherit;font-size:14px;}" +
    ".at-body{flex:1;overflow-y:auto;padding:16px 20px;}" +
    ".at-note{padding:1.5rem;text-align:center;color:var(--text3);}";
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.className = "at-open";
  btn.id = "atOpen";
  btn.innerHTML = "🗂️ All Teams Files";
  var header = document.querySelector(".sidebar-header");
  header.insertBefore(btn, header.firstChild);

  var panel = document.createElement("div");
  panel.className = "at-panel";
  panel.innerHTML = '<div class="at-head"><div class="at-title">All Teams Files</div><div class="at-crumbs" id="atCrumbs"></div>'
    + '<input type="text" id="atSearch" autocomplete="off"></div><div class="at-body" id="atBody"></div>';
  document.querySelector(".file-area").appendChild(panel);
  var body = panel.querySelector("#atBody"), search = panel.querySelector("#atSearch");

  async function call(payload, asBlob) {
    var s = (await sb.auth.getSession()).data.session;
    var res = await fetch(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY, "Authorization": "Bearer " + (s ? s.access_token : "") },
      body: JSON.stringify(payload),
    });
    if (asBlob && res.ok) return await res.blob();
    var data;
    try { data = await res.json(); } catch (e) { throw new Error("Server error " + res.status); }
    if (!res.ok || data.error) throw new Error(data.error || data.message || "Server error " + res.status);
    return data;
  }

  function show(on) {
    panel.style.display = on ? "flex" : "none";
    var browser = document.getElementById("fileBrowser"), empty = document.getElementById("emptyState");
    browser.style.display = on ? "none" : "";
    empty.style.display = on || browser.classList.contains("show") ? "none" : "";
  }
  btn.addEventListener("click", function () {
    currentCustomer = null;
    currentFolderId = null;
    document.getElementById("fileBrowser").classList.remove("show");
    renderCustomerList(filteredCustomers);
    document.getElementById("sidebar").classList.remove("open");
    show(true);
    trail = [];
    load();
  });
  ["selectCustomer", "jumpToFolder", "jumpToFile"].forEach(function (name) {
    var orig = window[name];
    window[name] = function () { show(false); return orig.apply(this, arguments); };
  });

  function crumbs() {
    var html = '<button data-i="-1">All teams</button>';
    trail.forEach(function (t, i) { html += '<span>›</span><button data-i="' + i + '">' + esc(t.label) + "</button>"; });
    panel.querySelector("#atCrumbs").innerHTML = html;
  }
  panel.querySelector("#atCrumbs").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    trail = trail.slice(0, Number(b.dataset.i) + 1);
    load();
  });

  async function load() {
    var mine = ++token;
    query = search.value = "";
    crumbs();
    var cur = trail[trail.length - 1];
    search.placeholder = !cur ? "Find a channel in any team…" : cur.team ? "Find a channel…" : "Filter this folder…";
    body.innerHTML = '<div class="at-note">Loading from Microsoft Teams…</div>';
    rows = []; items = [];
    try {
      if (!cur) {
        if (!teams) teams = (await call({ action: "teams" })).teams;
      } else if (cur.team) {
        await channelsOf(cur.team);
      } else {
        var data = await call(cur.channel ? { action: "open", team_id: cur.channel.team_id, channel_id: cur.channel.id } : { action: "browse", ref: cur.ref });
        if (mine !== token) return;
        items = data.items || [];
      }
      if (mine === token) render();
    } catch (e) {
      if (mine !== token) return;
      body.innerHTML = '<div class="at-note" style="color:var(--red);">❌ Could not load Teams files.<br><small>' + esc(e.message) + "</small></div>";
    }
  }

  async function channelsOf(team) {
    if (!channels[team.id]) {
      channels[team.id] = (await call({ action: "channels", team_id: team.id })).channels
        .map(function (c) { return { id: c.id, name: c.name, type: c.type, team_id: team.id, team_name: team.name }; });
    }
    return channels[team.id];
  }

  function has(name) { return String(name).toLowerCase().indexOf(query) !== -1; }
  function card(i, icon, name, meta) {
    return '<div class="folder-card" data-row="' + i + '"><div class="card-icon">' + icon + '</div><div class="card-name">' + esc(name)
      + '</div><div class="card-meta">' + esc(meta) + "</div></div>";
  }
  function channelCard(c, showTeam) {
    rows.push({ label: c.name, channel: c });
    var meta = (showTeam ? c.team_name : "") + (c.type !== "standard" ? (showTeam ? " · " : "") + "🔒 " + c.type : "");
    return card(rows.length - 1, "📁", c.name, meta);
  }
  function grid(label, cards, empty) {
    return cards.length ? '<div class="section-label">' + label + '</div><div class="file-grid">' + cards.join("") + "</div>"
      : '<div class="at-note">' + empty + "</div>";
  }

  async function searchEverywhere() {
    var mine = ++token, failed = 0;
    body.innerHTML = '<div class="at-note">Searching every team…</div>';
    var found = [];
    for (var i = 0; i < teams.length; i++) {
      try { found = found.concat(await channelsOf(teams[i])); } catch (e) { failed++; }
      if (mine !== token) return;
    }
    rows = [];
    var hits = found.filter(function (c) { return has(c.name); }).slice(0, 300);
    body.innerHTML = grid("💬 Channels", hits.map(function (c) { return channelCard(c, true); }), "No channel matches that.")
      + (failed ? '<div class="at-note">' + failed + " team(s) couldn't be read.</div>" : "");
  }

  function render() {
    var cur = trail[trail.length - 1];
    rows = [];
    if (!cur) {
      if (query) return searchEverywhere();
      body.innerHTML = grid("👥 Teams", teams.map(function (t) {
        rows.push({ label: t.name, team: t });
        return card(rows.length - 1, "👥", t.name, t.admin_only ? "🔒 Only admins see this" : "");
      }), "No teams found.");
    } else if (cur.team) {
      body.innerHTML = grid("💬 Channels", channels[cur.team.id].filter(function (c) { return has(c.name); })
        .map(function (c) { return channelCard(c, false); }), "No channels to show.");
    } else {
      var folders = [], files = "";
      items.forEach(function (it, i) {
        if (!has(it.name)) return;
        if (it.is_folder) {
          rows.push({ label: it.name, ref: it.ref });
          folders.push(card(rows.length - 1, "📁", it.name, it.child_count != null ? it.child_count + " item" + (it.child_count === 1 ? "" : "s") : ""));
        } else {
          files += '<div class="file-card" draggable="true" data-file="' + i + '"><div class="card-icon">' + fileIcon(it.name)
            + '</div><div class="card-name">' + esc(it.name) + '</div><div class="card-meta">' + formatSize(it.size)
            + '</div><button class="card-menu" title="Download">⬇️</button></div>';
        }
      });
      var html = (folders.length ? '<div class="section-label">📁 Folders</div><div class="file-grid">' + folders.join("") + "</div>" : "")
        + (files ? '<div class="section-label">📄 Files</div><div class="file-grid">' + files + "</div>" : "");
      body.innerHTML = html || '<div class="at-note">' + (query ? "Nothing matches that." : "This folder is empty.") + "</div>";
    }
  }

  search.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      query = search.value.trim().toLowerCase();
      if (!teams) return;
      if (!query && !trail.length) token++; // cancel a search still running
      render();
    }, 250);
  });

  async function download(it) {
    toast("⬇️ Downloading…");
    try {
      var blob = await call({ action: "file", ref: it.ref }, true);
      var url = URL.createObjectURL(blob);
      triggerBrowserDownload(url, it.name);
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    } catch (e) { toast("❌ Download failed: " + e.message, "err"); }
  }

  body.addEventListener("click", function (e) {
    var file = e.target.closest("[data-file]");
    if (file) {
      var it = items[Number(file.dataset.file)];
      if (e.target.closest(".card-menu")) return download(it);
      return NageoViewer.open(it.name, it.mime, function () { return call({ action: "file", ref: it.ref }, true); }, function () { download(it); });
    }
    var row = e.target.closest("[data-row]");
    if (!row) return;
    var r = rows[Number(row.dataset.row)];
    // A channel picked from search also gets its team in the breadcrumb.
    if (r.channel && !trail.length) {
      var team = teams.filter(function (t) { return t.id === r.channel.team_id; })[0];
      if (team) trail.push({ label: team.name, team: team });
    }
    trail.push(r);
    load();
  });

  // Drag out (Chrome/Edge): the temporary address is fetched on hover so it
  // is ready by the time the drag starts.
  var asked = {};
  async function ready(it) {
    var key = "at:" + it.ref;
    if (!NageoDrag.supported || asked[key] || NageoDrag.get(key)) return;
    asked[key] = true;
    try { NageoDrag.set(key, (await call({ action: "link", ref: it.ref })).url, 30 * 60 * 1000); }
    catch (e) { console.warn("Teams drag link:", e.message); }
    asked[key] = false;
  }
  body.addEventListener("mouseover", function (e) {
    var file = e.target.closest("[data-file]");
    if (file) ready(items[Number(file.dataset.file)]);
  });
  body.addEventListener("dragstart", function (e) {
    var file = e.target.closest("[data-file]");
    if (!file) return;
    if (!NageoDrag.supported) { e.preventDefault(); toast(NageoDrag.noSupport, "err"); return; }
    var it = items[Number(file.dataset.file)], url = NageoDrag.get("at:" + it.ref);
    if (!url) { e.preventDefault(); ready(it); toast("Getting that file ready. Try the drag again."); return; }
    e.dataTransfer.effectAllowed = "copy";
    NageoDrag.attach(e, it.name, it.mime, url);
  });
})();
