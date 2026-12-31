// NAGeo Files — "All Teams Files": every Teams team, channel and folder.
// Read-only (browse, preview, download, drag out). Talks to the
// nageo-files-teams-all edge function with the person's NAGeo sign-in.
(function () {
  "use strict";
  var URL_ = SUPABASE_URL + "/functions/v1/nageo-files-teams-all";
  var teams = null, channels = {};   // cached lists
  var trail = [];                    // [{label, team | channel | ref}]
  var isAdmin = false, tab = "files", chat = null;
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
    ".at-note{padding:1.5rem;text-align:center;color:var(--text3);}" +
    ".at-bar{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px;}.at-bar:empty{display:none;}" +
    ".at-btn{padding:7px 14px;border:1.5px solid var(--border);border-radius:20px;background:#fff;color:#1f2937;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;}" +
    ".at-btn.on{border-color:#5059C9;background:#eef0ff;color:#3b43a3;}" +
    ".at-msg{border:1px solid var(--border);border-radius:12px;background:#fff;color:#1f2937;padding:12px 14px;margin:0 0 10px;}" +
    ".at-reply{margin:10px 0 0 18px;padding-left:12px;border-left:3px solid #dfe1f7;}" +
    ".at-who{font-weight:800;font-size:13px;}.at-when{font-weight:400;color:var(--text3);margin-left:8px;}" +
    ".at-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;margin-top:4px;}" +
    ".at-att{display:inline-block;margin:6px 8px 0 0;font-size:13px;}" +
    ".at-over{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:2000;padding:16px;}" +
    ".at-box{background:#fff;color:#1f2937;border-radius:14px;padding:20px;width:100%;max-width:420px;max-height:90vh;overflow-y:auto;}" +
    ".at-box label{display:flex;gap:8px;align-items:flex-start;margin:8px 0;font-size:14px;cursor:pointer;}" +
    ".at-find{width:100%;margin:0 0 12px;padding:10px 14px;border:1.5px solid var(--border);border-radius:20px;font-family:inherit;font-size:14px;}" +
    ".at-people{margin-left:24px;max-height:200px;overflow-y:auto;}";
  document.head.appendChild(style);

  var btn = document.createElement("button");
  btn.className = "at-open";
  btn.id = "atOpen";
  btn.innerHTML = "🗂️ All Teams Files";
  var header = document.querySelector(".sidebar-header");
  header.insertBefore(btn, header.firstChild);

  var panel = document.createElement("div");
  panel.className = "at-panel";
  panel.innerHTML = '<div class="at-head"><div class="at-title">All Teams Files</div><div class="at-crumbs" id="atCrumbs"></div><div class="at-bar" id="atBar"></div>'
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
    if (!cur || !cur.channel) tab = "files";
    chat = null;
    bar();
    if (tab === "chat") return loadChat(mine, cur);
    search.placeholder = !cur ? "Find a channel in any team…" : cur.team ? "Find a channel…" : "Filter this folder…";
    body.innerHTML = '<div class="at-note">Loading from Microsoft Teams…</div>';
    rows = []; items = [];
    try {
      if (!cur) {
        if (!teams) await loadTeams();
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

  async function loadTeams() {
    var data = await call({ action: "teams" });
    teams = data.teams;
    isAdmin = !!data.is_admin;
    bar();
  }

  // Files / Chat tabs, and the admin's "who can see this" button.
  function bar() {
    var cur = trail[trail.length - 1], html = "";
    if (cur && cur.channel && cur.channel.chat) {
      html += '<button class="at-btn' + (tab === "files" ? " on" : "") + '" data-tab="files">📄 Files</button>'
        + '<button class="at-btn' + (tab === "chat" ? " on" : "") + '" data-tab="chat">💬 Chat</button>';
    }
    if (isAdmin && cur && (cur.team || cur.channel)) html += '<button class="at-btn" data-who>👥 Who can see this</button>';
    panel.querySelector("#atBar").innerHTML = html;
  }
  panel.querySelector("#atBar").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; return load(); }
    whoCanSee(trail[trail.length - 1]);
  });

  async function loadChat(mine, cur) {
    search.placeholder = "Search the messages loaded below…";
    body.innerHTML = '<div class="at-note">Loading the chat from Microsoft Teams…</div>';
    try {
      var data = await call({ action: "messages", team_id: cur.channel.team_id, channel_id: cur.channel.id });
      if (mine !== token) return;
      chat = { channel: cur.channel, list: data.messages || [], next: data.next, blocked: data.needs_permission, detail: data.detail, busy: false };
      render();
    } catch (e) {
      if (mine === token) body.innerHTML = '<div class="at-note" style="color:var(--red);">❌ Could not load the chat.<br><small>' + esc(e.message) + "</small></div>";
    }
  }
  async function older(all) {
    var c = chat, mine = token;
    if (!c || c.busy || !c.next) return;
    c.busy = true;
    render();
    try {
      do {
        var data = await call({ action: "messages", team_id: c.channel.team_id, channel_id: c.channel.id, next: c.next });
        if (mine !== token) return;
        c.list = c.list.concat(data.messages || []);
        c.next = data.next;
        render();
      } while (all && c.next);
    } catch (e) { toast("❌ " + e.message, "err"); }
    c.busy = false;
    if (mine === token) render();
  }

  function linked(text) {
    return esc(text).replace(/https?:\/\/[^\s<>()"']+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + "</a>"; });
  }
  function bubble(m) {
    var when = new Date(m.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    return '<div class="at-who">' + esc(m.from) + '<span class="at-when">' + esc(when) + "</span></div>"
      + (m.subject ? '<div class="at-text"><b>' + esc(m.subject) + "</b></div>" : "")
      + '<div class="at-text">' + linked(m.text) + "</div>"
      + m.attachments.map(function (a) {
        return a.url ? '<a class="at-att" href="' + esc(a.url).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener noreferrer">📎 ' + esc(a.name) + "</a>"
          : '<span class="at-att">📎 ' + esc(a.name) + "</span>";
      }).join("");
  }
  function renderChat() {
    if (chat.blocked) {
      body.innerHTML = '<div class="at-note">💬 Microsoft has not let NAGeo Files read this team\'s chat yet.'
        + (isAdmin && chat.detail ? "<br><small>" + esc(chat.detail) + "</small>" : "") + "</div>";
      return;
    }
    var html = chat.list.filter(function (m) { return matches(m, query); }).map(thread).join("");
    if (!html) html = '<div class="at-note">' + (query ? "Nothing loaded so far matches that." : "No messages here.") + "</div>";
    if (chat.next) html += chat.busy ? '<div class="at-note">Loading older messages…</div>'
      : '<div class="at-note">' + (query ? "Older messages are not searched until loaded.<br>" : "")
        + '<button class="at-btn" data-older="one">Load older</button> <button class="at-btn" data-older="all">Load all</button></div>';
    body.innerHTML = html;
  }

  // The same chat view for a customer's channel on their profile (teams.js).
  window.NageoTeamsChat = async function (el, teamId, channelId) {
    el.innerHTML = '<input type="text" class="at-find" autocomplete="off" placeholder="Search the messages loaded below…"><div></div>';
    var find = el.firstChild, out = el.lastChild;
    var list = [], next = null, busy = false, words = "";
    function note(text) { out.innerHTML = '<div class="at-note">' + text + "</div>"; }
    async function page() {
      var data = await call({ action: "messages", team_id: teamId, channel_id: channelId, next: next || undefined });
      if (data.needs_permission) throw new Error("Microsoft has not let NAGeo Files read this chat.");
      list = list.concat(data.messages || []);
      next = data.next;
    }
    function draw() {
      var html = list.filter(function (m) { return matches(m, words); }).map(thread).join("");
      if (!html) html = '<div class="at-note">' + (words ? "Nothing loaded so far matches that." : "No messages here.") + "</div>";
      if (next) html += busy ? '<div class="at-note">Loading older messages…</div>'
        : '<div class="at-note">' + (words ? "Older messages are not searched until loaded.<br>" : "")
          + '<button class="at-btn" data-more="one">Load older</button> <button class="at-btn" data-more="all">Load all</button></div>';
      out.innerHTML = html;
    }
    find.addEventListener("input", function () { words = find.value.trim().toLowerCase(); draw(); });
    out.addEventListener("click", async function (e) {
      var b = e.target.closest("[data-more]");
      if (!b || busy) return;
      busy = true;
      draw();
      try {
        do { await page(); draw(); } while (b.dataset.more === "all" && next && el.isConnected);
      } catch (err) { toast("❌ " + err.message, "err"); }
      busy = false;
      draw();
    });
    note("Loading the chat from Microsoft Teams…");
    try { await page(); draw(); }
    catch (e) { note("❌ Could not load the chat.<br><small>" + esc(e.message) + "</small>"); }
  };

  function matches(m, words) {
    return !words || [m].concat(m.replies).some(function (x) {
      return [x.from, x.subject, x.text].concat(x.attachments.map(function (a) { return a.name; })).join(" ").toLowerCase().indexOf(words) !== -1;
    });
  }
  function thread(m) {
    return '<div class="at-msg">' + bubble(m) + m.replies.map(function (r) { return '<div class="at-reply">' + bubble(r) + "</div>"; }).join("") + "</div>";
  }

  var LABEL = { admins: "🔒 Only admins", files: "✅ Everyone with Files", people: "👤 Selected people" };
  async function whoCanSee(cur) {
    var teamId = cur.team ? cur.team.id : cur.channel.team_id, channelId = cur.channel ? cur.channel.id : "";
    var over = document.createElement("div");
    over.className = "at-over";
    over.innerHTML = '<div class="at-box">Loading…</div>';
    document.body.appendChild(over);
    over.addEventListener("click", function (e) { if (e.target === over || e.target.closest("[data-close]")) over.remove(); });
    var got = await Promise.all([
      sb.from("nageo_teams_access").select("audience,people,chat").eq("team_id", teamId).eq("channel_id", channelId).maybeSingle(),
      sb.from("staff_profiles").select("user_id,full_name,is_admin,active").order("full_name"),
      sb.from("staff_apps").select("user_id,app_key").eq("app_key", "files"),
    ]);
    var failed = got.filter(function (r) { return r.error; })[0];
    if (failed) { over.firstChild.innerHTML = "❌ " + esc(failed.error.message) + '<br><button class="at-btn" data-close>Close</button>'; return; }
    var rule = got[0].data, withFiles = (got[2].data || []).map(function (a) { return a.user_id; });
    var staff = (got[1].data || []).filter(function (p) { return p.active && !p.is_admin && withFiles.indexOf(p.user_id) !== -1; });
    var now = rule ? rule.audience : "default";
    function radio(v, text) { return '<label><input type="radio" name="atWho" value="' + v + '"' + (now === v ? " checked" : "") + "> <span>" + text + "</span></label>"; }
    over.firstChild.innerHTML = "<b>Who can see “" + esc(cur.label) + "”</b><div style='font-size:13px;color:#6b7280;margin:4px 0 8px;'>Admins always see everything.</div>"
      + radio("default", channelId ? "Same as its team (private channels stay admins only)" : "Default: customer-file teams are open to everyone with Files, the rest admins only")
      + radio("admins", "Only admins")
      + radio("files", "Everyone with Files access")
      + radio("people", "Only these people:")
      + '<div class="at-people">' + (staff.map(function (p) {
        return '<label><input type="checkbox" data-person="' + esc(p.user_id) + '"' + (rule && rule.people.indexOf(p.user_id) !== -1 ? " checked" : "") + "> " + esc(p.full_name) + "</label>";
      }).join("") || "<small>No non-admin staff have Files access yet. Add it on the hub.</small>") + "</div>"
      + '<hr><label><input type="checkbox" id="atChatOk"' + (rule && rule.chat ? " checked" : "") + "> <span>They can also read the chat</span></label>"
      + (channelId ? "" : "<small>Applies to every standard channel in this team that has no setting of its own.</small><br>")
      + '<div class="at-bar" style="margin:14px 0 0;"><button class="at-btn on" data-save>Save</button><button class="at-btn" data-close>Cancel</button></div>';
    over.querySelector(".at-people").addEventListener("change", function () { over.querySelector('input[value="people"]').checked = true; });
    over.querySelector("[data-save]").addEventListener("click", async function () {
      var picked = over.querySelector('input[name="atWho"]:checked');
      if (!picked) return;
      var audience = picked.value, result;
      var table = sb.from("nageo_teams_access");
      if (audience === "default") result = await table.delete().eq("team_id", teamId).eq("channel_id", channelId);
      else result = await table.upsert({
        team_id: teamId, channel_id: channelId, audience: audience,
        people: audience === "people" ? Array.prototype.map.call(over.querySelectorAll("[data-person]:checked"), function (x) { return x.dataset.person; }) : [],
        chat: audience !== "admins" && over.querySelector("#atChatOk").checked,
        updated_at: new Date().toISOString(),
      });
      if (result.error) return toast("❌ " + result.error.message, "err");
      over.remove();
      toast("✅ Saved");
      channels = {};
      try {
        await loadTeams();
        if (cur.channel) {   // pick up the channel's new setting
          var fresh = (await channelsOf({ id: teamId, name: cur.channel.team_name })).filter(function (c) { return c.id === channelId; })[0];
          if (fresh) { cur.channel = fresh; if (!fresh.chat) tab = "files"; }
        }
      } catch (e) { toast("❌ " + e.message, "err"); }
      load();
    });
  }

  async function channelsOf(team) {
    if (!channels[team.id]) {
      channels[team.id] = (await call({ action: "channels", team_id: team.id })).channels
        .map(function (c) { return { id: c.id, name: c.name, type: c.type, chat: c.chat, audience: c.audience, own: c.own, team_id: team.id, team_name: team.name }; });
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
    if (c.audience) meta += (meta ? " · " : "") + LABEL[c.audience];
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
    if (tab === "chat") { if (chat) renderChat(); return; }
    if (!cur) {
      if (query) return searchEverywhere();
      body.innerHTML = grid("👥 Teams", teams.map(function (t) {
        rows.push({ label: t.name, team: t });
        return card(rows.length - 1, "👥", t.name, t.audience ? LABEL[t.audience] : "");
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
      if (!teams && tab !== "chat") return;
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
    var more = e.target.closest("[data-older]");
    if (more) return older(more.dataset.older === "all");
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
