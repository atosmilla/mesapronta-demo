(function () {
  const { load, update, onChange, brl, time, esc, accepting, bill, beep, toast, reset, uid } = MP;
  const $ = (id) => document.getElementById(id);
  let state = load();
  let view = "pedidos";
  let seenOrders = new Set(state.orders.map((o) => o.id));
  let seenCalls = new Set(state.calls.map((c) => c.id));
  const clientUrl = (n) => new URL(`cliente.html?mesa=${n}`, location.href).href;

  $("enter").onclick = () => {
    try { (window.__mpAudio ||= new AudioContext()).resume(); } catch (e) {}
    sessionStorage.setItem("mp_demo_in", "1");
    start();
  };
  if (sessionStorage.getItem("mp_demo_in")) start();

  function start() {
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    render();
  }

  $("nav").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.v === "ver") { window.open(clientUrl(3), "_blank"); return; }
    view = b.dataset.v;
    document.querySelectorAll(".p-nav button").forEach((x) => x.classList.toggle("active", x === b));
    render();
  };
  $("reset").onclick = () => {
    if (!confirm("Apagar os pedidos de teste e voltar ao início?")) return;
    reset();
    state = load();
    seenOrders = new Set(); seenCalls = new Set();
    render();
  };

  // ---------- tempo real ----------
  onChange((s) => {
    const fresh = s.orders.filter((o) => !seenOrders.has(o.id));
    const freshCalls = s.calls.filter((c) => !seenCalls.has(c.id));
    fresh.forEach((o) => seenOrders.add(o.id));
    freshCalls.forEach((c) => seenCalls.add(c.id));
    const changed = JSON.stringify(s) !== JSON.stringify(state);
    state = s;
    if (fresh.length || freshCalls.length) {
      beep(fresh.length ? 3 : 2);
      if (fresh.length) toast(`Novo pedido da mesa ${fresh[0].mesa}!`);
      if (fresh.length && s.restaurant.autoPrint) printOrder(fresh[0].id);
    }
    if (changed && !document.querySelector(".sheet-bg") && !document.activeElement?.matches("input,textarea,select")) render();
    else renderCalls();
  });

  function render() {
    $("rn").textContent = state.restaurant.name;
    $("av").textContent = state.restaurant.name[0];
    const pend = state.orders.filter((o) => !o.printed && !o.canceled).length;
    $("badge").textContent = pend;
    $("badge").classList.toggle("hidden", !pend);
    renderCalls();
    ({ pedidos, mesas, cardapio, qrcodes, config })[view]();
  }

  function renderCalls() {
    const html = state.calls.length
      ? `<div class="calls">${state.calls.map((c) => `<div class="call"><span class="bell">🔔</span><b style="font-size:1.1rem">Mesa ${c.mesa}</b>
          <span>${c.reason === "CONTA" ? "pediu a conta" : "está chamando o garçom"}</span><span class="muted" style="font-size:.85rem">${time(c.at)}</span>
          <button class="btn btn-dark btn-sm" style="margin-left:auto" data-call="${c.id}">Atendido</button></div>`).join("")}</div>`
      : "";
    if ($("calls").innerHTML !== html) $("calls").innerHTML = html;
    $("calls").onclick = (e) => {
      const id = e.target.dataset.call;
      if (!id) return;
      update((s) => (s.calls = s.calls.filter((c) => c.id !== id)));
      state = load();
      render();
    };
  }

  // ---------- Pedidos ----------
  function pedidos() {
    const acc = accepting(state.restaurant);
    const list = state.orders;
    $("view").innerHTML = `
      <div class="p-head"><h1>Pedidos</h1>
        <span class="pill ${acc ? "pill-green" : "pill-gray"}">${acc ? "Recebendo pedidos" : "Fora do horário"} · ${state.restaurant.openTime}–${state.restaurant.closeTime}</span>
        <span class="muted" style="font-size:.85rem">Impressão automática: ${state.restaurant.autoPrint ? "ligada" : "desligada"}</span>
        <a class="btn btn-primary btn-sm" style="margin-left:auto" href="${clientUrl(3)}" target="_blank">Abrir cardápio da Mesa 3 ↗</a>
      </div>
      ${list.length ? "" : `<div class="card muted" style="text-align:center">Nenhum pedido ainda. Abra o <b>cardápio da Mesa 3</b> em outra aba, faça um pedido e veja ele chegar aqui com som.</div>`}
      <div class="grid g-orders">${list.map((o) => `
        <div class="card order ${o.canceled ? "canceled" : !o.printed ? "new" : ""}">
          <div style="display:flex;gap:.75rem;align-items:flex-start">
            <div class="mesa-badge"><div><small>MESA</small><b>${o.mesa}</b></div></div>
            <div style="flex:1;min-width:0"><div style="font-weight:700">#${o.num} · ${esc(o.name)}</div>
              <div class="muted" style="font-size:.85rem">${time(o.at)} · ${o.canceled ? "CANCELADO" : o.printed ? "impresso" : "novo"}</div></div>
            <b>${brl(o.total)}</b>
          </div>
          <div style="border-top:1px solid #eee;margin-top:.75rem;padding-top:.75rem">
            ${o.items.map((i) => `<div><b>${i.qty}x</b> ${esc(i.name)}${i.note ? `<div class="note">⚠ ${esc(i.note)}</div>` : ""}</div>`).join("")}
          </div>
          <div style="display:flex;gap:.5rem;margin-top:1rem">
            <button class="btn btn-primary" style="flex:1" data-print="${o.id}">🖨️ Imprimir</button>
            <button class="btn btn-ghost" data-cancel="${o.id}">${o.canceled ? "Restaurar" : "Cancelar"}</button>
          </div>
        </div>`).join("")}</div>`;
    $("view").onclick = (e) => {
      const p = e.target.closest("[data-print]")?.dataset.print;
      const c = e.target.closest("[data-cancel]")?.dataset.cancel;
      if (p) printOrder(p);
      if (c) { update((s) => { const o = s.orders.find((x) => x.id === c); o.canceled = !o.canceled; }); state = load(); render(); }
    };
  }

  function printTicket(html) {
    $("ticket").innerHTML = html;
    setTimeout(() => window.print(), 50);
  }
  function printOrder(id) {
    const o = state.orders.find((x) => x.id === id);
    if (!o) return;
    update((s) => { s.orders.find((x) => x.id === id).printed = true; });
    state = load();
    render();
    printTicket(ticketHtml({ title: o.canceled ? "PEDIDO CANCELADO" : "PEDIDO", mesa: o.mesa, num: o.num, name: o.name, at: o.at, items: o.items, total: o.total }));
  }
  function ticketHtml(t) {
    const d = new Date(t.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    return `<div class="c" style="font-weight:700">${esc(state.restaurant.name)}</div><div class="c">${t.title}</div><div class="hr"></div>
      <div class="c big">MESA ${t.mesa}</div><div class="hr"></div>
      <div class="row"><span>${t.num ? "Pedido #" + t.num : "Emitido"}</span><span>${d}</span></div>
      ${t.name ? `<div style="font-size:15px;font-weight:700">Cliente: ${esc(t.name)}</div>` : ""}<div class="hr"></div>
      ${t.items.map((i) => `<div class="row it"><span>${i.qty}x ${esc(i.name)}</span><span style="font-weight:400;font-size:13px">${brl(i.qty * i.price)}</span></div>${i.note ? `<div style="padding-left:14px;font-weight:700">&gt;&gt; ${esc(i.note)}</div>` : ""}`).join("")}
      <div class="hr"></div>${(t.perPerson || []).map(([n, v]) => `<div class="row"><span>${esc(n)}</span><span>${brl(v)}</span></div>`).join("")}${t.perPerson ? '<div class="hr"></div>' : ""}
      <div class="row" style="font-size:16px;font-weight:900"><span>TOTAL</span><span>${brl(t.total)}</span></div><div class="hr"></div><div class="c" style="font-size:11px">MesaPronta</div>`;
  }

  // ---------- Mesas e caixa ----------
  function mesas() {
    $("view").innerHTML = `
      <div class="p-head"><h1>Mesas e caixa</h1><button class="btn btn-primary" style="margin-left:auto" id="addT">+ Adicionar mesa</button></div>
      <p class="muted" style="font-size:.9rem;margin-top:-.5rem"><b>Liberar</b> a mesa permite pedidos pelo QR Code. Ao <b>fechar a conta</b> no caixa, a mesa fica livre de novo.</p>
      <div class="grid g-tables">${state.tables.map((t) => {
        const b = t.session ? bill(state, t.session) : null;
        const calling = state.calls.some((c) => c.mesa === t.n);
        return `<div class="card tcard ${t.session ? "open" : ""} ${calling ? "calling" : ""}" style="display:flex;flex-direction:column;gap:.5rem;padding:1rem">
          <div class="line"><span style="font-size:1.4rem;font-weight:800">Mesa ${t.n}</span>${calling ? '<span class="bell">🔔</span>' : ""}</div>
          ${t.session ? `<span style="color:var(--green);font-weight:600;font-size:.85rem">● Liberada</span><span style="font-size:1.15rem;font-weight:700">${brl(b.total)}</span>
            <button class="btn btn-dark btn-sm" data-bill="${t.n}">Ver conta</button>`
          : `<span class="muted" style="font-size:.85rem">○ Livre</span><span style="font-size:1.15rem;font-weight:700;color:#ccc">—</span>
            <button class="btn btn-primary btn-sm" data-open="${t.n}">Liberar mesa</button>`}
        </div>`;
      }).join("")}</div>`;
    $("addT").onclick = () => { update((s) => s.tables.push({ n: Math.max(0, ...s.tables.map((t) => t.n)) + 1, session: null })); state = load(); render(); };
    $("view").onclick = (e) => {
      const o = e.target.dataset.open, b = e.target.dataset.bill;
      if (o) { update((s) => (s.tables.find((t) => t.n === +o).session = uid())); state = load(); render(); }
      if (b) openBill(+b);
    };
  }

  function openBill(n) {
    const t = state.tables.find((x) => x.n === n);
    const b = bill(state, t.session);
    $("sheet").innerHTML = `<div class="sheet-bg" id="sbg"><div class="sheet" style="max-width:640px">
      <div class="line" style="align-items:center"><h3>Mesa ${n} · Caixa</h3><button class="x" id="sx">×</button></div>
      ${b.orders.length ? b.orders.map((o) => `<div style="border-top:1px solid #eee;padding:.6rem 0">
        <div class="line muted" style="font-size:.85rem"><span>#${o.num} · <b style="color:var(--ink)">${esc(o.name)}</b> · ${time(o.at)}</span><span>${brl(o.total)}</span></div>
        ${o.items.map((i) => `<div class="line"><span>${i.qty}x ${esc(i.name)}${i.note ? ` <span class="muted" style="font-size:.85rem">(${esc(i.note)})</span>` : ""}</span><span class="muted">${brl(i.qty * i.price)}</span></div>`).join("")}
      </div>`).join("") : `<p class="muted">Nenhum pedido ainda.</p>`}
      <div class="card" style="border-color:var(--brand);margin-top:1rem">
        ${b.byName.map(([nm, v]) => `<div class="line"><span>${esc(nm)}</span><b>${brl(v)}</b></div>`).join("")}
        <div class="line" style="font-size:1.4rem;font-weight:800;border-top:1px solid #eee;margin-top:.5rem;padding-top:.5rem"><span>Total</span><span>${brl(b.total)}</span></div>
        <div style="display:flex;gap:.5rem;margin-top:1rem;flex-wrap:wrap">
          <button class="btn btn-ghost" id="pBill" style="flex:1">🖨️ Imprimir conta</button>
          <button class="btn btn-dark" id="close" style="flex:1">✓ Fechar conta (pago)</button>
        </div>
      </div></div></div>`;
    const closeSheet = () => ($("sheet").innerHTML = "");
    $("sx").onclick = closeSheet;
    $("sbg").onclick = (e) => { if (e.target.id === "sbg") closeSheet(); };
    $("pBill").onclick = () => printTicket(ticketHtml({ title: "CONTA DA MESA", mesa: n, at: new Date().toISOString(), items: b.orders.flatMap((o) => o.items.map((i) => ({ ...i, note: "" }))), perPerson: b.byName, total: b.total }));
    $("close").onclick = () => {
      if (!confirm(`Fechar a conta da mesa ${n} (${brl(b.total)})? A mesa ficará livre.`)) return;
      update((s) => { s.tables.find((x) => x.n === n).session = null; s.calls = s.calls.filter((c) => c.mesa !== n); });
      state = load();
      closeSheet();
      render();
      toast(`Conta da mesa ${n} fechada.`);
    };
  }

  // ---------- Cardápio ----------
  function cardapio() {
    $("view").innerHTML = `
      <div class="p-head"><h1>Cardápio</h1></div>
      <details class="card" style="margin-bottom:1rem"><summary style="cursor:pointer;font-weight:600">+ Adicionar item ao cardápio</summary>
        <div style="display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-top:1rem">
          <div><label class="label">Nome</label><input class="input" id="nName" /></div>
          <div><label class="label">Preço (R$)</label><input class="input" id="nPrice" placeholder="29,90" inputmode="decimal" /></div>
          <div><label class="label">Seção</label><select class="input" id="nCat">${state.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
          <div><label class="label">Descrição</label><input class="input" id="nDesc" /></div>
        </div>
        <p class="muted" style="font-size:.8rem">Na versão completa o restaurante também envia a foto de cada prato.</p>
        <button class="btn btn-primary" id="nAdd">Adicionar item</button>
      </details>
      ${state.categories.map((c) => `<section class="card" style="margin-bottom:1rem"><h2 style="font-size:1.15rem;margin-bottom:.25rem">${esc(c.name)}</h2>
        ${state.products.filter((p) => p.cat === c.id).map((p) => `<div class="prow">
          <div class="c-thumb" style="width:52px;height:52px;font-size:1.5rem;border-radius:10px">${p.emoji}</div>
          <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(p.name)} ${p.soldOut ? '<span class="tag-out">ESGOTADO</span>' : ""}</div><div class="muted" style="font-size:.85rem">${esc(p.desc)}</div></div>
          <b>${brl(p.price)}</b>
          <button class="btn btn-sm" style="${p.soldOut ? "background:var(--green);color:#fff" : "background:#fdecec;color:var(--red)"}" data-sold="${p.id}">${p.soldOut ? "Voltou" : "Esgotado"}</button>
        </div>`).join("")}</section>`).join("")}`;
    $("view").onclick = (e) => {
      const id = e.target.dataset.sold;
      if (!id) return;
      update((s) => { const p = s.products.find((x) => x.id === id); p.soldOut = !p.soldOut; });
      state = load();
      render();
    };
    $("nAdd").onclick = () => {
      const name = $("nName").value.trim();
      const price = Math.round(parseFloat($("nPrice").value.replace(/\./g, "").replace(",", ".")) * 100);
      if (!name || !price) return toast("Preencha nome e preço.");
      const cat = $("nCat").value;
      const emoji = state.categories.find((c) => c.id === cat)?.emoji || "🍽️";
      update((s) => s.products.push({ id: "p" + uid(), cat, name, desc: $("nDesc").value.trim(), price, emoji, soldOut: false }));
      state = load();
      render();
      toast("Item adicionado ao cardápio!");
    };
  }

  // ---------- QR Codes ----------
  function qrcodes() {
    $("view").innerHTML = `
      <div class="p-head"><h1>QR Codes das mesas</h1></div>
      <p class="muted" style="font-size:.9rem;margin-top:-.5rem">Na versão completa você imprime esta folha, recorta e cola cada QR na mesa. Cada QR já abre o cardápio na mesa certa.</p>
      <div class="grid g-qr">${state.tables.map((t) => `<div class="qrbox"><div style="font-weight:600;font-size:.9rem">${esc(state.restaurant.name)}</div>
        <div class="pill pill-yellow" style="font-size:1.3rem;margin:.4rem 0">MESA ${t.n}</div>
        <div id="qr${t.n}" style="display:flex;justify-content:center;margin:.25rem 0"></div>
        <div style="font-weight:600;font-size:.85rem">Aponte a câmera para ver o cardápio</div></div>`).join("")}</div>`;
    if (window.QRCode) state.tables.forEach((t) => new QRCode($("qr" + t.n), { text: clientUrl(t.n), width: 160, height: 160, correctLevel: QRCode.CorrectLevel.M }));
  }

  // ---------- Configurações ----------
  function config() {
    const r = state.restaurant;
    $("view").innerHTML = `
      <div class="p-head"><h1>Configurações</h1></div>
      <div class="card" style="max-width:640px;margin-bottom:1rem">
        <h2 style="font-size:1.1rem;margin-bottom:1rem">Restaurante</h2>
        <label class="label">Nome</label><input class="input" id="cName" value="${esc(r.name)}" />
        <p class="muted" style="font-size:.8rem">Na versão completa o restaurante envia a logo, que aparece no canto superior esquerdo do cardápio.</p>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:.75rem">
          <div><label class="label">Abre às</label><input class="input" type="time" id="cOpen" value="${r.openTime}" /></div>
          <div><label class="label">Fecha às</label><input class="input" type="time" id="cClose" value="${r.closeTime}" /></div>
          <div><label class="label">Tolerância (min)</label><input class="input" type="number" id="cGrace" value="${r.grace}" /></div>
        </div>
        <label style="display:flex;gap:.5rem;align-items:center;margin-top:1rem"><input type="checkbox" id="cAuto" ${r.autoPrint ? "checked" : ""} /> Imprimir pedidos automaticamente</label>
        <button class="btn btn-primary" id="cSave" style="margin-top:1rem">Salvar</button>
      </div>
      <div class="card" style="max-width:640px">
        <h2 style="font-size:1.1rem;margin-bottom:.5rem">Impressora térmica</h2>
        <p class="muted" style="font-size:.9rem">Cada pedido novo sai impresso na cozinha em papel de 80mm, com o número da mesa em destaque.</p>
        <button class="btn btn-dark" id="cTest">🖨️ Imprimir pedido de teste</button>
      </div>`;
    $("cSave").onclick = () => {
      update((s) => Object.assign(s.restaurant, { name: $("cName").value.trim() || "Restaurante", openTime: $("cOpen").value, closeTime: $("cClose").value, grace: +$("cGrace").value || 0, autoPrint: $("cAuto").checked }));
      state = load();
      render();
      toast("Configurações salvas.");
    };
    $("cTest").onclick = () => printTicket(ticketHtml({ title: "PEDIDO DE TESTE", mesa: 7, num: 123, name: "Cliente Teste", at: new Date().toISOString(),
      items: [{ qty: 2, name: "Parmegiana", price: 5990, note: "Uma sem cebola" }, { qty: 1, name: "Batata frita", price: 3290 }, { qty: 3, name: "Refrigerante lata", price: 690, note: "Bem gelado" }], total: 17340 }));
  }
})();
