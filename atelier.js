/* Atelier : module de admin.html (fabrication, commandes main propre, bobines, stock) */
(function () {
  var S = window.SLapp, sb = S.sb, esc = S.esc, money = S.money;
  var root = document.getElementById("admin"), onChange = function () {};
  var products = [], spools = [], orders = [], flashMsg = null, handCode = "";
  var MATERIALS = ["PLA", "PLA-CF", "TPU", "PETG", "PETG-CF", "ABS", "ASA"];
  var DONE = { made: "Prête", delivered: "Remise", cancelled: "Annulée" };

  function notice(msg, cls) { return '<div class="' + (cls || "notice") + '">' + esc(msg) + "</div>"; }
  function key(material, color) { return String(material || "").trim().toUpperCase() + "|" + String(color || "").trim().toLowerCase(); }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function g(n) { return Math.round(n) + " g"; }
  function duration(min) { var m = min % 60; return Math.floor(min / 60) + " h " + (m < 10 ? "0" : "") + m; }
  function printTime(o) {
    var total = 0, unknown = false;
    o.items.forEach(function (it) { var p = byId(products, it.product_id); if (p && p.print_minutes) total += p.print_minutes * it.qty; else unknown = true; });
    return total ? "Temps d'impression : " + duration(total) + (unknown ? " (sans les articles au temps inconnu)" : "") : "";
  }

  /* Une pièce s'imprime sur une seule bobine : on prend la plus entamée qui suffit */
  function take(pool, k, grams) {
    var best = null;
    pool.forEach(function (s) { if (s.key === k && s.left >= grams && (!best || s.left < best.left)) best = s; });
    if (best) best.left -= grams;
    return !!best;
  }
  function copy(pool) { return pool.map(function (s) { return { key: s.key, left: s.left }; }); }

  /* Un pack se compose de plusieurs pièces, chacune avec sa matière */
  function parts(p) {
    if (!p.components || !p.components.length) return [p];
    return products.filter(function (x) { return p.components.indexOf(x.slug) !== -1; });
  }
  function ready(p) { var l = parts(p); return l.length && l.every(function (x) { return x.print_grams && x.print_material; }); }
  function fillPacks() {
    products.forEach(function (p) {
      if (!p.components || !p.components.length) return;
      var l = parts(p);
      p.print_grams = l.every(function (x) { return x.print_grams; }) ? l.reduce(function (n, x) { return n + Number(x.print_grams); }, 0) : null;
      p.print_minutes = l.every(function (x) { return x.print_minutes; }) ? l.reduce(function (n, x) { return n + x.print_minutes; }, 0) : null;
      p.print_material = l.map(function (x) { return x.print_material || "?"; }).join(" + ");
    });
  }
  /* Nombre d'exemplaires imprimables dans une couleur, avec les bobines du moment */
  function count(pool, p, color) {
    var trial = copy(pool), n = 0;
    while (n < 999 && parts(p).every(function (x) { return take(trial, key(x.print_material, color), Number(x.print_grams)); })) n++;
    return n;
  }

  /* Commandes en attente, de la plus ancienne à la plus récente : chacune réserve son filament */
  function check() {
    var pool = spools.map(function (s) { return { key: key(s.material, s.color), left: Number(s.grams_left) }; });
    var stock = {}, result = {};
    products.forEach(function (p) { stock[p.id] = p.stock || 0; });
    orders.filter(function (o) { return o.status === "new"; }).reverse().forEach(function (o) {
      var trial = copy(pool), problems = [], unknown = [], need = {};
      o.items.forEach(function (it) {
        var p = byId(products, it.product_id);
        if (!p || !ready(p)) { unknown.push(it.name); return; }
        parts(p).forEach(function (x) {
          var k = key(x.print_material, it.color), missing = 0;
          for (var i = 0; i < it.qty; i++) if (!take(trial, k, Number(x.print_grams))) missing++;
          need[x.print_material + " " + it.color] = (need[x.print_material + " " + it.color] || 0) + it.qty * x.print_grams;
          if (missing) problems.push(missing + " × " + x.name + " en " + x.print_material + " " + it.color);
        });
      });
      var total = {};
      o.items.forEach(function (it) { total[it.product_id] = (total[it.product_id] || 0) + it.qty; });
      var fromStock = Object.keys(total).every(function (id) { return stock[id] >= total[id]; });
      var needTxt = Object.keys(need).map(function (n) { return g(need[n]) + " de " + n; }).join(", ");
      var cls, txt;
      if (!problems.length && !unknown.length) { cls = "yes"; txt = "✅ Faisable : il te faut " + needTxt + "."; pool = trial; }
      else if (problems.length) { cls = "no"; txt = "❌ Pas assez de filament pour " + problems.join(", ") + "."; }
      else { cls = "maybe"; txt = "❔ Renseigne le poids et la matière de " + unknown.join(", ") + " pour le savoir."; }
      if (fromStock) txt += " Des pièces sont en stock (vérifie la couleur).";
      result[o.id] = { cls: cls, txt: txt, stock: fromStock };
    });
    return { orders: result, pool: pool };
  }


  function orderHtml(o, v) {
    var lines = o.items.map(function (it) { return esc(it.qty) + " × " + esc(it.name) + " — <strong>" + esc(it.color) + "</strong>"; }).join("<br>");
    var actions = "";
    function b(act, label, ghost) { return '<button class="btn small' + (ghost ? " ghost" : "") + '" data-act="' + act + '" data-id="' + esc(o.id) + '">' + label + "</button>"; }
    if (o.status === "new") actions = (v.cls === "yes" ? b("filament", "Imprimée (retire le filament)") : "") + (v.stock ? b("stock", "Prise dans le stock", true) : "") + b("cancel", "Annuler", true);
    if (o.status === "made") actions = b("delivered", "Remise et payée");
    if (o.status === "delivered" || o.status === "cancelled") actions = b("delete", "Effacer", true);
    return '<div class="panel"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><strong>' + esc(o.friend_name) + " · " + money(o.total_cents) + "</strong><span>" +
      esc(S.dateFr(o.created_at)) + (DONE[o.status] ? " · " + DONE[o.status] : "") + "</span></div><p>" + lines + "</p>" +
      (o.note ? '<p style="color:var(--muted)">Note : ' + esc(o.note) + "</p>" : "") +
      (v ? '<p class="verdict ' + v.cls + '">' + esc(v.txt) + "</p>" + (printTime(o) ? "<p>⏱️ " + printTime(o) + "</p>" : "") : "") + '<div class="actions">' + actions + "</div></div>";
  }

  var tab = "make";

  function thumb(p) {
    var u = S.safeUrl(p.image_url);
    return u ? '<img src="' + esc(u) + '" alt="">' : '<div class="ph">' + esc(p.name.charAt(0)) + "</div>";
  }
  function groupsOf() {
    var list = [], seen = {};
    spools.forEach(function (s) {
      var k = key(s.material, s.color);
      if (!seen[k]) { seen[k] = 1; list.push({ k: k, material: s.material.toUpperCase(), label: s.color }); }
    });
    return list;
  }

  /* Onglet « Fabriquer » : une carte par produit, un gros chiffre */
  function makeView(pool) {
    var real = spools.map(function (s) { return { key: key(s.material, s.color), left: Number(s.grams_left) }; });
    var groups = groupsOf();
    var intro = '<p class="hint">Le gros chiffre = combien de pièces tu peux encore imprimer avec le filament qui reste, <b>une fois les commandes en cours servies</b>.</p>';
    return intro + '<div class="make">' + products.filter(function (p) { return p.status !== "draft"; }).map(function (p) {
      var head = '<div class="make-head">' + thumb(p) + "<div><h3>" + esc(p.name) + "</h3><p>" +
        (p.print_grams ? g(p.print_grams) : "poids ?") + " · " + (p.print_minutes ? duration(p.print_minutes) : "temps ?") + " · " + esc(p.print_material || "matière ?") + "</p></div></div>";
      var cost = costOf(p), margin = cost == null ? "" : '<p class="why">Filament ≈ ' + money(Math.round(cost * 100)) + " · il te reste ≈ " + money(p.price_cents - Math.round(cost * 100)) + " avant emballage et cotisations</p>";
      var stock = margin + '<p class="make-stock">' + (p.stock == null ? "Stock non suivi" : "<b>" + p.stock + "</b> déjà en stock") + "</p>";
      var body;
      if (!ready(p)) {
        body = '<p class="verdict maybe">Il manque un poids ou une matière.</p><button class="btn small ghost" data-tab="stock">Compléter</button>';
      } else {
        var wanted = parts(p).map(function (x) { return x.print_material.toUpperCase(); });
        var colors = [], seen = {};
        groups.forEach(function (x) { var c = x.label.trim().toLowerCase(); if (wanted.indexOf(x.material) !== -1 && !seen[c]) { seen[c] = 1; colors.push(x.label); } });
        var rows = colors.map(function (c) { return { label: c, free: count(pool, p, c), all: count(real, p, c) }; });
        var total = rows.reduce(function (n, x) { return n + x.free; }, 0), all = rows.reduce(function (n, x) { return n + x.all; }, 0);
        var missing = wanted.filter(function (m, i) { return wanted.indexOf(m) === i && !groups.some(function (x) { return x.material === m; }); });
        body = '<div class="big-num ' + (total ? "yes" : "no") + '"><b>' + total + "</b><span>" + (total > 1 ? "pièces possibles" : "pièce possible") + (rows.length === 1 ? " en " + esc(rows[0].label) : "") + (all !== total ? " (" + all + " sans les commandes)" : "") + "</span></div>" +
          (rows.length ? '<p class="why">' + filamentLeft(wanted) + "</p>" : "") +
          (rows.length > 1 ? '<div class="chips">' + rows.map(function (x) { return "<span>" + esc(x.label) + " <b>" + x.free + "</b></span>"; }).join("") + "</div>" : "") +
          (missing.length ? '<p class="verdict no">Aucune bobine de ' + esc(missing.join(" ni de ")) + '.</p><button class="btn small ghost" data-tab="spools">Ajouter une bobine</button>' : "");
      }
      if (p.material_note) body += '<p class="why">' + esc(p.material_note) + "</p>";
      return '<div class="panel">' + head + body + stock + "</div>";
    }).join("") + "</div>";
  }

  function filamentLeft(wanted) {
    return "Il te reste " + spools.filter(function (s) { return wanted.indexOf(s.material.toUpperCase()) !== -1; })
      .map(function (s) { return esc(g(s.grams_left) + " de " + s.material + " " + s.color); }).join(", ") + ".";
  }

  function spoolsView() {
    return '<p class="hint">Les commandes marquées « Imprimée » se retirent toutes seules. Pour le reste, note les grammes utilisés.</p><div class="make">' + spools.map(function (s) {
      var left = Number(s.grams_left), base = Number(s.grams_initial), pct = Math.min(100, Math.round(left / base * 100));
      return '<div class="panel" data-spool="' + esc(s.id) + '"><h3>' + esc(s.color) + " <small>" + esc(s.material) + "</small></h3>" +
        '<div class="big-num ' + (pct > 20 ? "yes" : "no") + '"><b>' + g(left) + "</b><span>sur " + g(base) + "</span></div>" +
        '<div class="gauge"><i style="width:' + pct + '%"></i></div>' +
        '<div class="use"><input data-used type="number" min="0" step="any" inputmode="decimal" placeholder="Grammes utilisés" aria-label="Grammes utilisés"><button class="btn small" data-act="use" data-id="' + esc(s.id) + '">Retirer</button></div>' +
        '<details class="desc"><summary>Corriger ou supprimer</summary><div class="at-row">' +
        '<label>Prix payé (€)<input data-f="price_cents" data-euro type="number" min="0" step="any" value="' + (s.price_cents == null ? "" : esc(s.price_cents / 100)) + '"></label>' +
        '<label>Restant (g)<input data-f="grams_left" type="number" min="0" max="20000" step="any" value="' + esc(s.grams_left) + '"></label>' +
        '<label>De base (g)<input data-f="grams_initial" type="number" min="1" max="20000" step="any" value="' + esc(s.grams_initial) + '"></label>' +
        '<button class="btn small ghost" data-act="del-spool" data-id="' + esc(s.id) + '">Supprimer</button></div></details></div>';
    }).join("") + "</div>" +
      '<form id="spool-form" class="panel"><h3>+ Nouvelle bobine</h3><div class="at-row"><label>Matière<select name="material">' + MATERIALS.map(function (m) { return "<option>" + m + "</option>"; }).join("") + "</select></label>" +
      '<label>Couleur<input name="color" required maxlength="30" placeholder="Noir"></label>' +
      '<label>Poids de base (g)<input name="base" type="number" required min="1" max="20000" step="any" value="1000" inputmode="decimal"></label>' +
      '<label>Il reste (g)<input name="grams" type="number" min="0" max="20000" step="any" placeholder="si entamée" inputmode="decimal"></label>' +
      '<label>Prix payé (€)<input name="price" type="number" min="0" step="any" placeholder="pour la marge" inputmode="decimal"></label></div>' +
      '<button class="btn small" type="submit">Ajouter la bobine</button></form>';
  }

  function productsView() {
    function field(p, f, label, attrs) { return "<label>" + label + '<input data-f="' + f + '" type="number" ' + attrs + ' value="' + (p[f] == null ? "" : esc(p[f])) + '"></label>'; }
    return '<p class="hint">Stock = pièces déjà imprimées. Poids et temps : ceux affichés par Bambu Studio pour une pièce.</p>' + products.map(function (p) {
      var head = '<div class="panel" data-product="' + esc(p.id) + '"><div class="make-head">' + thumb(p) + "<div><h3>" + esc(p.name) + "</h3><p>" + esc(p.material_note || "") + '</p></div></div><div class="at-row">';
      if (p.components && p.components.length) return head + field(p, "stock", "En stock", 'min="0" inputmode="numeric" placeholder="non suivi"') + "<p>" + esc(p.print_material) + (p.print_grams ? " · " + g(p.print_grams) : "") + (p.print_minutes ? " · " + duration(p.print_minutes) : "") + "</p></div></div>";
      return head +
        field(p, "stock", "En stock", 'min="0" inputmode="numeric" placeholder="non suivi"') +
        field(p, "print_grams", "Poids (g)", 'min="1" step="any" inputmode="decimal"') +
        field(p, "print_minutes", "Temps (min)", 'min="1" inputmode="numeric"') +
        '<label>Matière<select data-f="print_material"><option value="">?</option>' + MATERIALS.map(function (m) { return "<option" + (m === p.print_material ? " selected" : "") + ">" + m + "</option>"; }).join("") + "</select></label></div></div>";
    }).join("");
  }

  /* Alerte si trop d'impression en attente */
  function warnHtml() {
    var min = 0;
    orders.filter(function (o) { return o.status === "new"; }).forEach(function (o) {
      o.items.forEach(function (it) { var p = byId(products, it.product_id); if (p && p.print_minutes) min += p.print_minutes * it.qty; });
    });
    if (min < 600) return "";
    return '<div class="notice">⏱️ ' + duration(min) + " d'impression en attente : prévois plusieurs jours, et préviens tes potes du délai.</div>";
  }

  /* Coût du filament au gramme pour une matière (moyenne des bobines dont le prix est connu) */
  function costPerGram(material) {
    var l = spools.filter(function (s) { return s.price_cents != null && s.material.toUpperCase() === String(material).toUpperCase(); });
    var g0 = l.reduce(function (n, s) { return n + Number(s.grams_initial); }, 0);
    return g0 ? l.reduce(function (n, s) { return n + s.price_cents; }, 0) / g0 / 100 : null;
  }
  function costOf(p) {
    var l = parts(p), total = 0;
    for (var i = 0; i < l.length; i++) {
      var c = costPerGram(l[i].print_material);
      if (c == null || !l[i].print_grams) return null;
      total += c * l[i].print_grams;
    }
    return total;
  }

  function ordersView(c) {
    var open = orders.filter(function (o) { return o.status === "new" || o.status === "made"; });
    var done = orders.filter(function (o) { return o.status === "delivered" || o.status === "cancelled"; });
    return '<div class="panel"><h3>Le lien pour tes potes</h3><p class="hint">Ils commandent sans compte et sans payer.</p>' +
      '<div class="actions"><button class="btn small" data-act="copy">Copier le lien</button><a class="btn small ghost" href="' + esc("main-propre.html" + (handCode ? "#code=" + handCode : "")) + '">Voir la page</a></div>' +
      '<details class="desc"><summary>Code du lien</summary><div class="use"><input data-code value="' + esc(handCode) + '" maxlength="20" aria-label="Code du lien"><button class="btn small" data-act="save-code">Changer</button></div><p class="hint">Vide = page ouverte à tous. Changer le code désactive les anciens liens.</p></details></div>' + warnHtml() +
      (open.length ? open.map(function (o) { return orderHtml(o, c.orders[o.id]); }).join("") : notice("Aucune commande en cours.")) +
      (done.length ? "<details><summary>Commandes terminées (" + done.length + ")</summary>" + done.map(function (o) { return orderHtml(o); }).join("") + "</details>" : "");
  }

  var views = {
    make: function () { return makeView(check().pool); },
    orders: function () { return ordersView(check()); },
    spools: spoolsView,
    stock: productsView
  };

  function load() {
    return Promise.all([
      sb.from("products").select("id,name,stock,print_grams,print_material,print_minutes,status,price_cents,image_url,slug,components,material_note").eq("kind", "product").order("sort_order"),
      sb.from("spools").select("*").order("created_at"),
      sb.from("hand_orders").select("*").order("created_at", { ascending: false }).limit(200),
      sb.from("hand_config").select("value").eq("key", "code").maybeSingle()
    ]).then(function (r) {
      if (r.some(function (x) { return x.error; })) throw new Error("lecture");
      products = r[0].data; spools = r[1].data; orders = r[2].data; handCode = (r[3].data && r[3].data.value) || "";
      fillPacks();
    });
  }
  function after(okMsg) {
    return function (r) {
      return load().then(function () {
        onChange(r.error ? "Impossible : " + r.error.message : okMsg, !r.error);
      });
    };
  }

  function bind() {
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
      if (act === "copy") {
        var link = new URL("main-propre.html", location.href).href + (handCode ? "#code=" + handCode : "");
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { b.textContent = "Lien copié ✓"; }, function () { prompt("Copie ce lien :", link); });
        return;
      }
      if (act === "save-code") {
        var nc = b.closest("details").querySelector("[data-code]").value.trim().replace(/[^A-Za-z0-9]/g, "");
        b.disabled = true;
        sb.from("hand_config").upsert({ key: "code", value: nc }).then(after(nc ? "Code changé : recopie le lien." : "Code retiré : la page est ouverte à tous."));
        return;
      }
      if (act === "use") {
        var sp = byId(spools, id), input = b.closest("[data-spool]").querySelector("[data-used]"), used = Number(input.value);
        if (!(used > 0)) { input.focus(); return; }
        if (used > Number(sp.grams_left)) { alert("Il ne reste que " + g(sp.grams_left) + " sur cette bobine."); return; }
        b.disabled = true;
        sb.from("spools").update({ grams_left: Math.round((sp.grams_left - used) * 100) / 100 }).eq("id", id).then(after(used + " g retirés."));
        return;
      }
      b.disabled = true;
      if (act === "filament" || act === "stock") sb.rpc("make_hand_order", { p_id: id, p_source: act }).then(after("Commande prête."));
      else if (act === "delivered") sb.from("hand_orders").update({ status: "delivered", paid: true, paid_at: new Date().toISOString() }).eq("id", id).then(after("Commande remise et payée."));
      else if (act === "cancel" && confirm("Annuler cette commande ?")) sb.from("hand_orders").update({ status: "cancelled" }).eq("id", id).then(after("Commande annulée."));
      else if (act === "delete" && confirm("Effacer définitivement ?")) sb.from("hand_orders").delete().eq("id", id).then(after("Commande effacée."));
      else if (act === "del-spool" && confirm("Supprimer cette bobine ?")) sb.from("spools").delete().eq("id", id).then(after("Bobine supprimée."));
      else b.disabled = false;
    });
    root.addEventListener("change", function (e) {
      var spool = e.target.closest("[data-spool]"), prod = e.target.closest("[data-product]"), v = e.target.value;
      if (spool) {
        var field = e.target.getAttribute("data-f");
        if (!field || v === "" || Number(v) < 0) return;
        var change = {}; change[field] = e.target.hasAttribute("data-euro") ? Math.round(Number(v) * 100) : Number(v);
        sb.from("spools").update(change).eq("id", spool.getAttribute("data-spool")).then(after("Bobine mise à jour."));
      } else if (prod) {
        var f = e.target.getAttribute("data-f"), patch = {};
        patch[f] = v === "" ? null : f === "print_material" ? v : f === "stock" ? Math.max(0, parseInt(v, 10)) : f === "print_minutes" ? Math.round(Number(v)) : Number(v);
        sb.from("products").update(patch).eq("id", prod.getAttribute("data-product")).then(after("Produit enregistré."));
      }
    });
    root.addEventListener("submit", function (e) {
      var f = e.target;
      if (f.id !== "spool-form") return;
      e.preventDefault();
      sb.from("spools").insert({ material: f.elements.material.value, color: f.elements.color.value.trim(), grams_initial: Number(f.elements.base.value), price_cents: f.elements.price.value === "" ? null : Math.round(Number(f.elements.price.value) * 100), grams_left: Number(f.elements.grams.value === "" ? f.elements.base.value : f.elements.grams.value) }).then(after("Bobine ajoutée."));
    });
  }

  window.SLatelier = {
    load: load,
    html: function (name) { return views[name](); },
    bind: function (cb) { onChange = cb; bind(); },
    data: function () { return { products: products, spools: spools, orders: orders }; }
  };
})();
