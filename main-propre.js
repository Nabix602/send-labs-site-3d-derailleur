/* Commande main propre : sans compte ni paiement en ligne */
(function () {
  var S = window.SLapp, sb = S.sb, esc = S.esc, money = S.money;
  var root = document.getElementById("hand");
  var data = null;

  function colorsFor(material) {
    var list = data.colors.filter(function (c) { return !material || c.material === material.toUpperCase(); }).map(function (c) { return c.color; });
    return list.filter(function (c, i) { return list.indexOf(c) === i; }).sort();
  }

  function lineHtml() {
    return '<div class="at-row" data-line>' +
      '<label>Produit<select data-product>' + data.products.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + " · " + money(p.price_cents) + "</option>"; }).join("") + "</select></label>" +
      '<label>Couleur<select data-color></select></label>' +
      '<label data-other-box hidden>Quelle couleur ?<input data-other maxlength="30"></label>' +
      '<label>Quantité<input data-qty type="number" min="1" max="20" value="1" inputmode="numeric"></label>' +
      '<button type="button" class="btn small ghost" data-remove>Retirer</button></div>';
  }
  function product(line) {
    var id = line.querySelector("[data-product]").value;
    return data.products.filter(function (p) { return p.id === id; })[0];
  }
  function fillColors(line) {
    var sel = line.querySelector("[data-color]");
    sel.innerHTML = colorsFor(product(line).material).map(function (c) { return "<option>" + esc(c) + "</option>"; }).join("") + '<option value="">Autre couleur…</option>';
    line.querySelector("[data-other-box]").hidden = sel.value !== "";
  }
  function total() {
    var t = 0;
    root.querySelectorAll("[data-line]").forEach(function (l) { t += product(l).price_cents * (parseInt(l.querySelector("[data-qty]").value, 10) || 0); });
    root.querySelector("#hand-total").textContent = money(t);
  }
  function addLine() {
    var box = root.querySelector("#lines");
    box.insertAdjacentHTML("beforeend", lineHtml());
    fillColors(box.lastElementChild);
    total();
  }
  function render() {
    root.innerHTML = '<form id="hand-form"><div class="panel"><label>Ton prénom<input name="name" required maxlength="60"></label></div>' +
      '<div class="panel"><div id="lines"></div><button type="button" class="btn small ghost" id="add-line" style="margin-top:12px">+ Ajouter un article</button></div>' +
      '<div class="panel"><label>Un détail à préciser ? (vélo, modèle…)<textarea name="note" maxlength="400" rows="3"></textarea></label>' +
      '<p style="margin-top:12px">Total à payer en main propre : <strong id="hand-total"></strong></p></div>' +
      '<div id="hand-msg"></div><button class="btn" type="submit">Envoyer ma commande</button></form>';
    addLine();
  }
  function msg(t) { root.querySelector("#hand-msg").innerHTML = '<div class="notice">' + esc(t) + "</div>"; }

  root.addEventListener("click", function (e) {
    if (e.target.id === "add-line") { if (root.querySelectorAll("[data-line]").length < 20) addLine(); }
    else if (e.target.matches("[data-remove]")) {
      if (root.querySelectorAll("[data-line]").length > 1) { e.target.closest("[data-line]").remove(); total(); }
    } else if (e.target.id === "again") render();
  });
  root.addEventListener("change", function (e) {
    var line = e.target.closest("[data-line]");
    if (!line) return;
    if (e.target.matches("[data-product]")) fillColors(line);
    if (e.target.matches("[data-color]")) line.querySelector("[data-other-box]").hidden = e.target.value !== "";
    total();
  });
  root.addEventListener("input", function (e) { if (e.target.matches("[data-qty]")) total(); });
  root.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector("button[type=submit]");
    var items = Array.prototype.map.call(f.querySelectorAll("[data-line]"), function (l) {
      return { product_id: product(l).id, qty: parseInt(l.querySelector("[data-qty]").value, 10) || 0, color: l.querySelector("[data-color]").value || l.querySelector("[data-other]").value.trim() };
    });
    if (items.some(function (i) { return !i.color; })) return msg("Précise la couleur que tu veux.");
    btn.disabled = true;
    sb.rpc("submit_hand_order", { p_name: f.elements.name.value, p_items: items, p_note: f.elements.note.value }).then(function (r) {
      if (r.error) { btn.disabled = false; return msg(r.error.message || "Envoi impossible."); }
      root.innerHTML = '<div class="ok">C\'est envoyé ! On te dit quand c\'est prêt, tu paies à la remise.</div><p style="text-align:center"><button class="btn ghost small" id="again">Nouvelle commande</button></p>';
    });
  });

  sb.rpc("hand_catalog").then(function (r) {
    if (r.error || !r.data || !r.data.products.length) { root.innerHTML = '<div class="notice">Chargement impossible, réessaie dans un instant.</div>'; return; }
    data = r.data;
    render();
  });
})();
