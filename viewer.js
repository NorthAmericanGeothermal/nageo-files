// NAGeo Files — previews for every file type, and dragging files out of the site.
// Everything is rendered inside this browser; no file is sent to a viewing service.
(function () {
  "use strict";
  var LIBS = {
    docx: "https://cdn.jsdelivr.net/npm/docx-preview@0.3.5/dist/docx-preview.min.js",
    xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
    heic: "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js",
    utif: "https://cdn.jsdelivr.net/npm/utif@3.1.0/UTIF.js"
  };
  var loading = {};
  function load(key) {
    if (!loading[key]) loading[key] = new Promise(function (ok, bad) {
      var s = document.createElement("script");
      s.src = LIBS[key];
      s.onload = ok;
      s.onerror = function () { delete loading[key]; s.remove(); bad(new Error("Could not load the preview tool. Check your internet and try again.")); };
      document.head.appendChild(s);
    });
    return loading[key];
  }

  function h(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function extOf(name) { var m = /\.([^.]+)$/.exec(name || ""); return m ? m[1].toLowerCase() : ""; }

  var urls = [];
  function objUrl(blob) { var u = URL.createObjectURL(blob); urls.push(u); return u; }
  var openToken = 0;
  function cleanup() {
    urls.forEach(function (u) { URL.revokeObjectURL(u); });
    urls = [];
  }

  function box() { return document.getElementById("previewContent"); }
  function note(msg) { return '<div style="padding:2rem;text-align:center;color:var(--text3);">' + msg + "</div>"; }

  // Document contents go in a frame that cannot run scripts.
  function frame(body, css) {
    var f = document.createElement("iframe");
    f.className = "preview-pdf";
    f.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
    f.style.background = "#fff";
    f.srcdoc = '<!doctype html><meta charset="utf-8"><base target="_blank">' +
      "<style>body{margin:0;padding:12px;font:13px/1.45 Arial,sans-serif;color:#111;background:#fff}" +
      "table{border-collapse:collapse}td,th{border:1px solid #d5d9e0;padding:3px 8px;vertical-align:top;white-space:pre-wrap}" +
      "pre{white-space:pre-wrap;word-break:break-word}img{max-width:100%}" + (css || "") + "</style>" + body;
    return f;
  }
  function show(node) { var b = box(); b.innerHTML = ""; b.appendChild(node); }
  function el(tag, attrs) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }

  var MEDIA = {
    image: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", avif: "image/avif", ico: "image/x-icon" },
    video: { mp4: "video/mp4", m4v: "video/mp4", mov: "video/mp4", webm: "video/webm", ogv: "video/ogg" },
    audio: { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", aac: "audio/aac", flac: "audio/flac" }
  };
  var SHEETS = ["xlsx", "xls", "xlsm", "xlsb", "ods", "csv", "tsv", "numbers"];
  var TEXT = ["txt", "log", "json", "xml", "md", "ini", "yml", "yaml", "js", "css", "sql", "vcf", "ics", "dxf", "gbxml"];

  async function showDocx(blob, alive) {
    await load("docx");
    var body = document.createElement("div"), styles = document.createElement("div");
    await window.docx.renderAsync(blob, body, styles, { useBase64URL: true, inWrapper: true, ignoreLastRenderedPageBreak: false });
    if (alive()) show(frame(styles.innerHTML + body.innerHTML, "body{padding:0}td,th{border-color:transparent;white-space:normal}"));
  }

  async function showSheet(blob, ext, alive) {
    await load("xlsx");
    var MAX = 2000;
    var opts = { cellDates: true, sheetRows: MAX + 1 };
    var wb = (ext === "csv" || ext === "tsv")
      ? window.XLSX.read(await blob.text(), Object.assign({ type: "string", raw: true }, opts))
      : window.XLSX.read(new Uint8Array(await blob.arrayBuffer()), Object.assign({ type: "array" }, opts));
    if (!alive()) return;
    var wrap = el("div", { style: "width:75vw" });
    var tabs = el("div", { style: "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px" });
    var area = el("div", {});
    function pick(i) {
      var sheet = wb.Sheets[wb.SheetNames[i]];
      var table = sheet && sheet["!ref"] ? window.XLSX.utils.sheet_to_html(sheet, { header: "", footer: "" }) : "<p>This sheet is empty.</p>";
      var cut = sheet && sheet["!fullref"] && sheet["!fullref"] !== sheet["!ref"] ? "<p>Showing the first " + MAX + " rows. Download the file to see the rest.</p>" : "";
      area.innerHTML = "";
      area.appendChild(frame(cut + table));
      Array.from(tabs.children).forEach(function (b, n) { b.style.background = n === i ? "#2a7de1" : "#fff"; b.style.color = n === i ? "#fff" : "#333"; });
    }
    wb.SheetNames.forEach(function (name, i) {
      var b = el("button", { type: "button", style: "padding:6px 12px;border:1px solid #cbd2dc;border-radius:8px;cursor:pointer;font-family:inherit;font-size:12.5px" });
      b.textContent = name;
      b.onclick = function () { pick(i); };
      tabs.appendChild(b);
    });
    if (wb.SheetNames.length > 1) wrap.appendChild(tabs);
    wrap.appendChild(area);
    show(wrap);
    pick(0);
  }

  // PowerPoint: the words and pictures of each slide, not the exact layout.
  async function showSlides(blob, alive) {
    var zip = await window.JSZip.loadAsync(blob);
    var num = function (p) { return +p.match(/(\d+)\.xml$/)[1]; };
    var slides = Object.keys(zip.files).filter(function (p) { return /^ppt\/slides\/slide\d+\.xml$/.test(p); }).sort(function (a, b) { return num(a) - num(b); });
    var out = "<p><i>Simple view: slide text and pictures. Download for the exact layout.</i></p>";
    for (var i = 0; i < slides.length; i++) {
      var xml = new DOMParser().parseFromString(await zip.file(slides[i]).async("string"), "application/xml");
      out += "<div style='border:1px solid #d5d9e0;border-radius:8px;padding:12px 16px;margin-bottom:12px'><b>Slide " + (i + 1) + "</b>";
      Array.from(xml.getElementsByTagName("a:p")).forEach(function (p) {
        var t = Array.from(p.getElementsByTagName("a:t")).map(function (n) { return n.textContent; }).join("");
        if (t.trim()) out += "<div>" + h(t) + "</div>";
      });
      var rels = zip.file("ppt/slides/_rels/slide" + num(slides[i]) + ".xml.rels");
      if (rels) {
        var found = (await rels.async("string")).match(/media\/[^"]+\.(png|jpe?g|gif)/gi) || [];
        for (var j = 0; j < found.length; j++) {
          var pic = zip.file("ppt/" + found[j]);
          var type = /png$/i.test(found[j]) ? "png" : /gif$/i.test(found[j]) ? "gif" : "jpeg";
          if (pic) out += "<img style='max-height:220px;margin:8px 8px 0 0' src='data:image/" + type + ";base64," + (await pic.async("base64")) + "'>";
        }
      }
      out += "</div>";
    }
    if (alive()) show(frame(out));
  }

  async function showZip(blob, alive) {
    var zip = await window.JSZip.loadAsync(blob);
    var rows = Object.keys(zip.files).filter(function (p) { return !zip.files[p].dir; }).map(function (p) { return "<tr><td>" + h(p) + "</td></tr>"; });
    if (alive()) show(frame("<p>" + rows.length + " files inside this zip:</p><table>" + rows.join("") + "</table>"));
  }

  async function showEmail(blob, alive) {
    var PostalMime = (await import("https://cdn.jsdelivr.net/npm/postal-mime@2.4.4/+esm")).default;
    var m = await new PostalMime().parse(await blob.arrayBuffer());
    var who = function (a) { return a ? h(a.name ? a.name + " <" + a.address + ">" : a.address) : ""; };
    var head = "<p><b>" + h(m.subject || "(no subject)") + "</b><br>From: " + who(m.from) + "<br>To: " + (m.to || []).map(who).join(", ") + "</p>";
    var atts = (m.attachments || []).map(function (a) { return h(a.filename || "attachment"); });
    if (atts.length) head += "<p>Attachments: " + atts.join(", ") + "</p>";
    if (alive()) show(frame(head + "<hr>" + (m.html || "<pre>" + h(m.text || "") + "</pre>")));
  }

  async function render(name, mime, blob, alive) {
    var ext = extOf(name);
    mime = (mime || "").toLowerCase();
    if (ext === "heic" || ext === "heif") {
      await load("heic");
      var jpg = await window.heic2any({ blob: blob, toType: "image/jpeg", quality: 0.85 });
      if (alive()) show(el("img", { class: "preview-img", src: objUrl([].concat(jpg)[0]) }));
      return;
    }
    if (ext === "tif" || ext === "tiff") {
      await load("utif");
      var buf = await blob.arrayBuffer();
      var pages = window.UTIF.decode(buf);
      var holder = el("div", { style: "max-height:75vh;overflow:auto" });
      pages.slice(0, 20).forEach(function (pg) {
        window.UTIF.decodeImage(buf, pg);
        var c = document.createElement("canvas");
        c.width = pg.width; c.height = pg.height; c.className = "preview-img";
        var img = c.getContext("2d").createImageData(pg.width, pg.height);
        img.data.set(window.UTIF.toRGBA8(pg));
        c.getContext("2d").putImageData(img, 0, 0);
        holder.appendChild(c);
      });
      if (alive()) show(holder);
      return;
    }
    if (ext === "pdf" || mime === "application/pdf") {
      show(el("iframe", { class: "preview-pdf", src: objUrl(new Blob([blob], { type: "application/pdf" })) }));
      return;
    }
    if (MEDIA.image[ext] || mime.indexOf("image/") === 0) {
      show(el("img", { class: "preview-img", src: objUrl(new Blob([blob], { type: MEDIA.image[ext] || mime })), alt: name }));
      return;
    }
    if (MEDIA.video[ext] || mime.indexOf("video/") === 0) {
      show(el("video", { controls: "", style: "max-width:75vw;max-height:75vh", src: objUrl(new Blob([blob], { type: MEDIA.video[ext] || mime })) }));
      return;
    }
    if (MEDIA.audio[ext] || mime.indexOf("audio/") === 0) {
      show(el("audio", { controls: "", style: "width:60vw", src: objUrl(new Blob([blob], { type: MEDIA.audio[ext] || mime })) }));
      return;
    }
    if (ext === "docx" || ext === "docm" || ext === "dotx") return showDocx(blob, alive);
    if (SHEETS.indexOf(ext) > -1) return showSheet(blob, ext, alive);
    if (ext === "pptx" || ext === "ppsx") return showSlides(blob, alive);
    if (ext === "eml") return showEmail(blob, alive);
    if (ext === "zip") return showZip(blob, alive);
    if (ext === "html" || ext === "htm" || mime === "text/html") { var page = await blob.text(); if (alive()) show(frame(page, "td,th{border-color:transparent;white-space:normal}")); return; }
    if (TEXT.indexOf(ext) > -1 || mime.indexOf("text/") === 0) { var t = await blob.text(); if (alive()) show(frame("<pre>" + h(t.slice(0, 500000)) + "</pre>")); return; }
    throw new Error("NOPREVIEW");
  }

  // open(name, mime, getBlob, download)
  async function open(name, mime, getBlob, download) {
    var token = ++openToken;
    var alive = function () { return token === openToken; };
    cleanup();
    document.getElementById("previewTitle").textContent = name;
    box().innerHTML = note("Loading preview…");
    openModal("modalPreview");
    var fail = function (msg) {
      box().innerHTML = note(msg + '<br><br><button type="button" id="pvDownload" style="padding:8px 16px;background:var(--blue);color:#fff;border:0;border-radius:8px;cursor:pointer">Download</button>');
      document.getElementById("pvDownload").onclick = download;
    };
    try {
      var blob = await getBlob();
      if (!alive()) return;
      await render(name, mime, blob, alive);
    } catch (e) {
      if (!alive()) return;
      if (e.message === "NOPREVIEW") fail("This kind of file can't be shown in the browser.");
      else fail("❌ Could not show this file.<br><small>" + h(e.message || e) + "</small>");
    }
  }

  // Closing the window stops any video or audio that is playing.
  var modal = document.getElementById("modalPreview");
  if (modal) new MutationObserver(function () {
    if (!modal.classList.contains("open")) {
      modal.querySelectorAll("video,audio").forEach(function (m) { m.pause(); });
    }
  }).observe(modal, { attributes: true, attributeFilter: ["class"] });

  // ── Drag a file out of the site (Chrome / Edge) ──
  // The browser needs the file's web address at the instant the drag starts,
  // so addresses are fetched ahead of time.
  var links = {}; // key -> { url, at }
  var FRESH = 50 * 60 * 1000;
  var drag = {
    internal: false,
    // Only Chrome and Edge can hand a dragged file to another window or the desktop.
    supported: !!window.chrome,
    noSupport: "Safari can't drag files out of a website. Open NAGeo Files in Chrome to do that.",
    get: function (key) { var l = links[key]; return l && Date.now() - l.at < l.life ? l.url : null; },
    set: function (key, url, life) { links[key] = { url: url, at: Date.now(), life: life || FRESH }; },
    attach: function (evt, name, mime, url) {
      var safe = String(name).replace(/[:\r\n\/\\]+/g, "-");
      evt.dataTransfer.setData("DownloadURL", (mime || "application/octet-stream") + ":" + safe + ":" + url);
    }
  };
  // A drop back onto this page must not upload a second copy of the file.
  document.addEventListener("dragstart", function () { drag.internal = true; }, true);
  document.addEventListener("mousemove", function () { drag.internal = false; }, true);

  window.NageoViewer = { open: open };
  window.NageoDrag = drag;
})();
