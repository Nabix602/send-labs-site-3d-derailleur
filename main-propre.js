/* Commande main propre : la boutique avec photos, sans compte ni paiement en ligne */
(function () {
  var S = window.SLapp, sb = S.sb, esc = S.esc, money = S.money;
  var root = document.getElementById("hand");
  var data = null, cart = [], form = { name: "", note: "" };
  var code = (location.hash.match(/code=([A-Za-z0-9]+)/) || [])[1] || "";

  function byId(id) { return data.products.filter(function (p) { return p.id === id; })[0]; }
  function colorsFor(material) {
    var list = data.colors.filter(function (c) { return !material || c.material === material.toUpperCase(); }).map(function (c) { return c.color; });
    list = list.filter(function (c, i) { return list.indexOf(c) === i; }).sort();
    return list.length ? list : ["Noir", "Blanc"];
  }

  function cardHtml(p) {
    var photos = [p.image_url].concat(p.gallery || []).map(S.safeUrl).filter(Boolean);
    var soon = p.status !== "published";
    var was = p.compare_price_cents > p.price_cents ? '<span class="was">' + money(p.compare_price_cents) + "</span> " : "";
    return '<article class="card" data-card="' + esc(p.id) + '"><div class="img">' +
      (photos[0] ? '<img data-main src="' + esc(photos[0]) + '" alt="' + esc(p.name) + '" loading="lazy">' : '<img class="fallback" src="logo.png" alt="">') + "</div>" +
      '<div class="body">' + (soon ? '<span class="badge">Bientôt disponible</span>' : "") +
      (photos.length > 1 ? '<div class="thumbs2">' + photos.map(function (u, i) { return '<button type="button" data-photo="' + esc(u) + '" class="' + (i ? "" : "on") + '" aria-label="Photo ' + (i + 1) + '"><img src="' + esc(u) + '" alt="" loading="lazy"></button>'; }).join("") + "</div>" : "") +
      "<h3>" + esc(p.name) + "</h3>" + (p.tagline ? "<p>" + esc(p.tagline) + "</p>" : "") +
      (p.description ? '<details class="desc"><summary>Voir les détails</summary><p>' + esc(p.description).replace(/\n/g, "<br>") + "</p></details>" : "") +
      '<p class="price">' + was + "<strong>" + money(p.price_cents) + "</strong></p>" +
      (soon ? "" : '<div class="chips" role="group" aria-label="Couleur">' + colorsFor(p.material).map(function (c, i) { return '<button type="button" data-color="' + esc(c) + '" class="' + (i ? "" : "on") + '">' + esc(c) + "</button>"; }).join("") +
        '<button type="button" data-color="">Autre…</button></div>' +
        '<input data-other maxlength="30" placeholder="Quelle couleur ?" aria-label="Autre couleur" hidden>' +
        '<button type="button" class="btn small" data-order="' + esc(p.id) + '">Ajouter à ma commande</button>') +
      "</div></article>";
  }

  function renderCart() {
    var box = root.querySelector("#recap"), bar = root.querySelector("#bar");
    var total = cart.reduce(function (n, i) { return n + byId(i.id).price_cents * i.qty; }, 0);
    var count = cart.reduce(function (n, i) { return n + i.qty; }, 0);
    bar.hidden = !count;
    bar.innerHTML = "<span>" + count + (count > 1 ? " articles" : " article") + " · <strong>" + money(total) + '</strong></span><button type="button" class="btn small" data-go>Terminer ↓</button>';
    box.innerHTML = cart.length ? cart.map(function (i, n) {
      return '<div class="recap-line"><span><strong>' + esc(byId(i.id).name) + "</strong><br>" + esc(i.color) + " · " + money(byId(i.id).price_cents * i.qty) + '</span><span class="qty">' +
        '<button type="button" data-qty="-1" data-n="' + n + '" aria-label="Retirer 1">−</button><b>' + i.qty + '</b><button type="button" data-qty="1" data-n="' + n + '" aria-label="Ajouter 1">+</button></span></div>';
    }).join("") + '<p class="recap-total">À payer en main propre : <strong>' + money(total) + "</strong></p>" : '<p style="color:var(--muted)">Choisis un produit au-dessus.</p>';
  }

  function render() {
    root.innerHTML = '<div class="grid">' + data.products.map(cardHtml).join("") + "</div>" +
      '<form class="panel" id="hand-form"><h3>Ma commande</h3><div id="recap"></div>' +
      '<label>Ton prénom<input name="name" required maxlength="60" value="' + esc(form.name) + '"></label>' +
      '<label>Un détail à préciser ? (vélo, modèle…)<textarea name="note" maxlength="400" rows="2">' + esc(form.note) + "</textarea></label>" +
      '<div id="hand-msg"></div><button class="btn" type="submit">Envoyer ma commande</button></form><div class="order-bar" id="bar" hidden></div>';
    renderCart();
  }
  function msg(t) { root.querySelector("#hand-msg").innerHTML = '<div class="notice">' + esc(t) + "</div>"; }

  root.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b) return;
    var card = b.closest("[data-card]");
    if (b.hasAttribute("data-photo")) {
      card.querySelector("[data-main]").src = b.getAttribute("data-photo");
      card.querySelectorAll("[data-photo]").forEach(function (x) { x.classList.toggle("on", x === b); });
    } else if (b.hasAttribute("data-color")) {
      card.querySelectorAll("[data-color]").forEach(function (x) { x.classList.toggle("on", x === b); });
      card.querySelector("[data-other]").hidden = b.getAttribute("data-color") !== "";
    } else if (b.hasAttribute("data-order")) {
      var other = card.querySelector("[data-other]");
      var color = card.querySelector("[data-color].on").getAttribute("data-color") || other.value.trim();
      if (!color) { other.focus(); return; }
      var id = b.getAttribute("data-order"), line = cart.filter(function (i) { return i.id === id && i.color === color; })[0];
      if (line) line.qty = Math.min(20, line.qty + 1);
      else if (cart.length < 20) cart.push({ id: id, color: color, qty: 1 });
      renderCart();
      b.textContent = "Ajouté ✓";
      setTimeout(function () { b.textContent = "Ajouter à ma commande"; }, 1200);
    } else if (b.hasAttribute("data-qty")) {
      var n = +b.getAttribute("data-n");
      cart[n].qty = Math.min(20, cart[n].qty + +b.getAttribute("data-qty"));
      if (cart[n].qty < 1) cart.splice(n, 1);
      renderCart();
    } else if (b.hasAttribute("data-go")) root.querySelector("#hand-form").scrollIntoView({ behavior: "smooth" });
    else if (b.id === "again") { cart = []; form.note = ""; render(); }
  });
  root.addEventListener("input", function (e) { if (e.target.name === "name" || e.target.name === "note") form[e.target.name] = e.target.value; });
  root.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!cart.length) return msg("Ajoute au moins un produit.");
    var btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    sb.rpc("submit_hand_order", { p_name: form.name, p_items: cart.map(function (i) { return { product_id: i.id, qty: i.qty, color: i.color }; }), p_note: form.note, p_code: code }).then(function (r) {
      if (r.error) { btn.disabled = false; return msg(r.error.message || "Envoi impossible."); }
      root.innerHTML = '<div class="ok">C\'est envoyé ! On te dit quand c\'est prêt, tu paies à la remise.</div><p style="text-align:center"><button class="btn ghost small" id="again">Nouvelle commande</button></p>';
      window.scrollTo(0, 0);
    });
  });

  sb.rpc("hand_catalog").then(function (r) {
    if (r.error || !r.data || !r.data.products.length) { root.innerHTML = '<div class="notice">Chargement impossible, réessaie dans un instant.</div>'; return; }
    data = r.data;
    if (data.needs_code && !code) { root.innerHTML = '<div class="notice">Cette page est privée. Utilise le lien complet que l\'atelier t\'a envoyé.</div>'; return; }
    render();
  });
})();
