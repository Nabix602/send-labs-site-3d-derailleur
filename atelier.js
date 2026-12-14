/* Atelier (admin) : stock, bobines, faisabilité des commandes main propre */
(function () {
  var S = window.SLapp, sb = S.sb, esc = S.esc, money = S.money;
  var root = document.getElementById("atelier");
  var products = [], spools = [], orders = [], flashMsg = null;
  var MATERIALS = ["PLA", "PLA-CF", "TPU", "PETG", "ABS", "ASA"];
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

  /* Commandes en attente, de la plus ancienne à la plus récente : chacune réserve son filament */
  function check() {
    var pool = spools.map(function (s) { return { key: key(s.material, s.color), left: Number(s.grams_left) }; });
    var stock = {}, result = {};
    products.forEach(function (p) { stock[p.id] = p.stock || 0; });
    orders.filter(function (o) { return o.status === "new"; }).reverse().forEach(function (o) {
      var trial = copy(pool), problems = [], unknown = [], need = {};
      o.items.forEach(function (it) {
        var p = byId(products, it.product_id);
        if (!p || !p.print_grams || !p.print_material) { unknown.push(it.name); return; }
        var k = key(p.print_material, it.color), missing = 0;
        for (var i = 0; i < it.qty; i++) if (!take(trial, k, Number(p.print_grams))) missing++;
        need[p.print_material + " " + it.color] = (need[p.print_material + " " + it.color] || 0) + it.qty * p.print_grams;
        if (missing) problems.push(missing + " × " + it.name + " en " + p.print_material + " " + it.color);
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

  function capacity(pool, k, grams) {
    return pool.filter(function (s) { return s.key === k; }).reduce(function (n, s) { return n + Math.floor(s.left / grams); }, 0);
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
    var intro = '<p class="hint">Le gros chiffre = combien tu peux encore imprimer de ce produit, <b>une fois les commandes en cours servies</b>.</p>';
    return intro + '<div class="make">' + products.filter(function (p) { return p.status !== "draft"; }).map(function (p) {
      var head = '<div class="make-head">' + thumb(p) + "<div><h3>" + esc(p.name) + "</h3><p>" +
        (p.print_grams ? g(p.print_grams) : "poids ?") + " · " + (p.print_minutes ? duration(p.print_minutes) : "temps ?") + " · " + esc(p.print_material || "matière ?") + "</p></div></div>";
      var stock = '<p class="make-stock">' + (p.stock == null ? "Stock non suivi" : "<b>" + p.stock + "</b> déjà en stock") + "</p>";
      var body;
      if (!p.print_grams || !p.print_material) {
        body = '<p class="verdict maybe">Il manque ' + (!p.print_grams ? "le poids" : "la matière") + '.</p><button class="btn small ghost" data-tab="products">Compléter</button>';
      } else {
        var mine = groups.filter(function (x) { return x.material === p.print_material.toUpperCase(); });
        var total = mine.reduce(function (n, x) { return n + capacity(pool, x.k, p.print_grams); }, 0);
        var all = mine.reduce(function (n, x) { return n + capacity(real, x.k, p.print_grams); }, 0);
        body = '<div class="big-num ' + (total ? "yes" : "no") + '"><b>' + total + "</b><span>à imprimer" + (all !== total ? " (" + all + " sans les commandes)" : "") + "</span></div>" +
          (mine.length ? '<div class="chips">' + mine.map(function (x) { return "<span>" + esc(x.label) + " <b>" + capacity(pool, x.k, p.print_grams) + "</b></span>"; }).join("") + "</div>"
            : '<p class="verdict no">Aucune bobine de ' + esc(p.print_material) + '.</p><button class="btn small ghost" data-tab="spools">Ajouter une bobine</button>');
      }
      return '<div class="panel">' + head + body + stock + "</div>";
    }).join("") + "</div>";
  }

  function spoolsView() {
    return '<p class="hint">Les commandes marquées « Imprimée » se retirent toutes seules. Pour le reste, note les grammes utilisés.</p><div class="make">' + spools.map(function (s) {
      var left = Number(s.grams_left), base = Number(s.grams_initial), pct = Math.min(100, Math.round(left / base * 100));
      return '<div class="panel" data-spool="' + esc(s.id) + '"><h3>' + esc(s.color) + " <small>" + esc(s.material) + "</small></h3>" +
        '<div class="big-num ' + (pct > 20 ? "yes" : "no") + '"><b>' + g(left) + "</b><span>sur " + g(base) + "</span></div>" +
        '<div class="gauge"><i style="width:' + pct + '%"></i></div>' +
        '<div class="use"><input data-used type="number" min="0" step="any" inputmode="decimal" placeholder="Grammes utilisés" aria-label="Grammes utilisés"><button class="btn small" data-act="use" data-id="' + esc(s.id) + '">Retirer</button></div>' +
        '<details class="desc"><summary>Corriger ou supprimer</summary><div class="at-row">' +
        '<label>Restant (g)<input data-f="grams_left" type="number" min="0" max="20000" step="any" value="' + esc(s.grams_left) + '"></label>' +
        '<label>De base (g)<input data-f="grams_initial" type="number" min="1" max="20000" step="any" value="' + esc(s.grams_initial) + '"></label>' +
        '<button class="btn small ghost" data-act="del-spool" data-id="' + esc(s.id) + '">Supprimer</button></div></details></div>';
    }).join("") + "</div>" +
      '<form id="spool-form" class="panel"><h3>+ Nouvelle bobine</h3><div class="at-row"><label>Matière<select name="material">' + MATERIALS.map(function (m) { return "<option>" + m + "</option>"; }).join("") + "</select></label>" +
      '<label>Couleur<input name="color" required maxlength="30" placeholder="Noir"></label>' +
      '<label>Poids de base (g)<input name="base" type="number" required min="1" max="20000" step="any" value="1000" inputmode="decimal"></label>' +
      '<label>Il reste (g)<input name="grams" type="number" min="0" max="20000" step="any" placeholder="si entamée" inputmode="decimal"></label></div>' +
      '<button class="btn small" type="submit">Ajouter la bobine</button></form>';
  }

  function productsView() {
    function field(p, f, label, attrs) { return "<label>" + label + '<input data-f="' + f + '" type="number" ' + attrs + ' value="' + (p[f] == null ? "" : esc(p[f])) + '"></label>'; }
    return '<p class="hint">Stock = pièces déjà imprimées. Poids et temps : ceux affichés par Bambu Studio pour une pièce.</p>' + products.map(function (p) {
      return '<div class="panel" data-product="' + esc(p.id) + '"><div class="make-head">' + thumb(p) + "<div><h3>" + esc(p.name) + '</h3></div></div><div class="at-row">' +
        field(p, "stock", "En stock", 'min="0" inputmode="numeric" placeholder="non suivi"') +
        field(p, "print_grams", "Poids (g)", 'min="1" step="any" inputmode="decimal"') +
        field(p, "print_minutes", "Temps (min)", 'min="1" inputmode="numeric"') +
        '<label>Matière<select data-f="print_material"><option value="">?</option>' + MATERIALS.map(function (m) { return "<option" + (m === p.print_material ? " selected" : "") + ">" + m + "</option>"; }).join("") + "</select></label></div></div>";
    }).join("");
  }

  function ordersView(c) {
    var open = orders.filter(function (o) { return o.status === "new" || o.status === "made"; });
    var done = orders.filter(function (o) { return o.status === "delivered" || o.status === "cancelled"; });
    return '<div class="panel"><h3>Le lien pour tes potes</h3><p class="hint">Ils commandent sans compte et sans payer.</p>' +
      '<div class="actions"><button class="btn small" data-act="copy">Copier le lien</button><a class="btn small ghost" href="main-propre.html">Voir la page</a></div></div>' +
      (open.length ? open.map(function (o) { return orderHtml(o, c.orders[o.id]); }).join("") : notice("Aucune commande en cours.")) +
      (done.length ? "<details><summary>Commandes terminées (" + done.length + ")</summary>" + done.map(function (o) { return orderHtml(o); }).join("") + "</details>" : "");
  }

  function render() {
    var c = check();
    var waiting = orders.filter(function (o) { return o.status === "new" || o.status === "made"; }).length;
    var toGet = orders.filter(function (o) { return o.status === "made"; }).reduce(function (n, o) { return n + o.total_cents; }, 0);
    var got = orders.filter(function (o) { return o.paid; }).reduce(function (n, o) { return n + o.total_cents; }, 0);
    function kpi(v, l) { return '<div class="kpi"><b>' + v + "</b><span>" + l + "</span></div>"; }
    var names = { make: "🖨️ Fabriquer", orders: "📦 Commandes" + (waiting ? " (" + waiting + ")" : ""), spools: "🧵 Bobines", products: "⚙️ Produits" };
    var h = '<div class="kpis four">' + kpi(waiting, "commandes en cours") + kpi(money(toGet), "à encaisser") + kpi(money(got), "encaissé") +
      kpi(g(spools.reduce(function (n, s) { return n + Number(s.grams_left); }, 0)), "de filament") + "</div>";
    h += '<div class="tabs">' + Object.keys(names).map(function (k) { return '<button data-tab="' + k + '" class="' + (k === tab ? "on" : "") + '">' + names[k] + "</button>"; }).join("") + "</div>";
    h += '<div id="flash">' + (flashMsg ? notice(flashMsg[0], flashMsg[1] ? "ok" : "notice") : "") + "</div>";
    h += tab === "make" ? makeView(c.pool) : tab === "orders" ? ordersView(c) : tab === "spools" ? spoolsView() : productsView();
    root.innerHTML = h;
  }

  function load() {
    return Promise.all([
      sb.from("products").select("id,name,stock,print_grams,print_material,print_minutes,status,image_url").eq("kind", "product").order("sort_order"),
      sb.from("spools").select("*").order("created_at"),
      sb.from("hand_orders").select("*").order("created_at", { ascending: false }).limit(200)
    ]).then(function (r) {
      if (r.some(function (x) { return x.error; })) { root.innerHTML = notice("Lecture impossible."); return; }
      products = r[0].data; spools = r[1].data; orders = r[2].data;
      render();
    });
  }
  function after(okMsg) {
    return function (r) {
      flashMsg = r.error ? ["Impossible : " + r.error.message, false] : [okMsg, true];
      return load().then(function () { if (r.error) window.scrollTo(0, 0); });
    };
  }

  function bind() {
    root.addEventListener("click", function (e) {
      var t = e.target.closest("[data-tab]");
      if (t) { tab = t.getAttribute("data-tab"); flashMsg = null; render(); return; }
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
      if (act === "copy") {
        var link = new URL("main-propre.html", location.href).href;
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { b.textContent = "Lien copié ✓"; }, function () { prompt("Copie ce lien :", link); });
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
      else if (act === "delivered") sb.from("hand_orders").update({ status: "delivered", paid: true }).eq("id", id).then(after("Commande remise et payée."));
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
        var change = {}; change[field] = Number(v);
        sb.from("spools").update(change).eq("id", spool.getAttribute("data-spool")).then(after("Bobine mise à jour."));
      } else if (prod) {
        var f = e.target.getAttribute("data-f"), patch = {};
        patch[f] = v === "" ? null : f === "print_material" ? v : f === "stock" ? Math.max(0, parseInt(v, 10)) : f === "print_minutes" ? Math.round(Number(v)) : Number(v);
        sb.from("products").update(patch).eq("id", prod.getAttribute("data-product")).then(after("Produit enregistré."));
      }
    });
    root.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target;
      sb.from("spools").insert({ material: f.elements.material.value, color: f.elements.color.value.trim(), grams_initial: Number(f.elements.base.value), grams_left: Number(f.elements.grams.value === "" ? f.elements.base.value : f.elements.grams.value) }).then(after("Bobine ajoutée."));
    });
  }

  sb.auth.getSession().then(function (r) {
    var s = r.data && r.data.session;
    if (!s) { root.innerHTML = notice("Connecte-toi avec ton compte administrateur.") + '<p style="text-align:center;margin-top:20px"><a class="btn" href="connexion.html?next=atelier.html">Se connecter</a></p>'; return; }
    return sb.from("profiles").select("role").eq("id", s.user.id).maybeSingle().then(function (p) {
      if (!p.data || p.data.role !== "admin") { root.innerHTML = notice("Accès réservé aux administrateurs."); return; }
      bind();
      return load();
    });
  }).catch(function () { root.innerHTML = notice("Chargement impossible."); });
})();
