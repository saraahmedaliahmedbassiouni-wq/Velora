/* VÉLORA cart page — front-end demo using localStorage.
   Shares the 'veloraCart' key with shop.js, so items added in the shop appear here.
   Cart item shape (set by shop.js): { productId, name, price, size, colour, quantity } */
(async () => {
  await (window.VELORA_PRODUCTS_READY || Promise.resolve([]));
  const {
    CART_KEY, SAVED_KEY, PREFS_KEY,
    FREE_SHIPPING_AT, SHIPPING, MAX_QTY, PROMOS,
    read, write, cleanCart: clean, readPrefs,
    money, keyOf, imageOf, numberOf, esc, count, plural,
    deliveryWindow, computeTotals
  } = window.VELORA_STORE;

  const catalog = window.VELORA_PRODUCTS || [];
  const byId = Object.fromEntries(catalog.map(p => [p.id, p]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Storage ---------- */
  let cart = clean(read(CART_KEY, []));
  let saved = clean(read(SAVED_KEY, []));
  let prefs = readPrefs();

  const persist = () => { write(CART_KEY, cart); write(SAVED_KEY, saved); write(PREFS_KEY, prefs); };

  const totals = () => computeTotals(cart, prefs);

  /* ---------- Toast with undo ---------- */
  const toastBox = $('[data-toast]');
  let undoAction = null;
  function toast(message, undo) {
    undoAction = undo || null;
    toastBox.innerHTML = `<span>${esc(message)}</span>${undo ? '<button type="button" class="toast-undo">Undo</button>' : ''}`;
    toastBox.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { toastBox.classList.remove('show'); undoAction = null; }, undo ? 5500 : 2800);
  }
  toastBox.addEventListener('click', e => {
    if (!e.target.closest('.toast-undo') || !undoAction) return;
    undoAction(); undoAction = null;
    toastBox.classList.remove('show');
  });

  /* ---------- Rendering ---------- */
  const list = $('#bag-items');

  function sizeSelect(item, idPrefix) {
    const sizes = byId[item.productId]?.sizes || [item.size];
    if (sizes.length < 2) return `<span class="line-meta-value">${esc(item.size)}</span>`;
    const id = `${idPrefix}-${item.productId}-${item.size}`.replace(/\s+/g, '');
    return `<label class="visually-hidden" for="${id}">Size for ${esc(item.name)}</label>
      <select id="${id}" class="mini-select" data-size>${sizes.map(s => `<option value="${esc(s)}"${s === item.size ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>`;
  }

  function thumb(id, name, asButton) {
    const open = asButton
      ? `<button type="button" class="line-image" data-details aria-label="View order details for ${esc(name)}">`
      : `<a class="line-image" href="shop.html#${esc(id)}" aria-label="View ${esc(name)} in the shop">`;
    return `${open}
      <img src="${imageOf(id)}" alt="" loading="lazy" onerror="this.parentElement.classList.add('image-missing');this.remove();">
      <span class="image-placeholder"><span>V</span></span>
      <span class="product-number">${numberOf(id)}</span>${asButton ? '<span class="line-image-hint">Details</span></button>' : '</a>'}`;
  }

  function renderItems() {
    list.innerHTML = cart.map((item, index) => {
      const product = byId[item.productId] || {};
      return `<li class="line-item" data-key="${esc(keyOf(item))}" style="--i:${index}">
        ${thumb(item.productId, item.name, true)}
        <div class="line-body">
          <div class="line-top">
            <div>
              <p class="product-category">${esc(product.category || 'VÉLORA')}${product.group ? ' · ' + esc(product.group) : ''}</p>
              <h3><button type="button" class="line-name" data-details>${esc(item.name)}</button></h3>
            </div>
            <p class="line-total" aria-label="Line total">${money(item.price * item.quantity)}</p>
          </div>
          <div class="line-meta">
            <span><small>Colour</small><span class="line-meta-value">${esc(item.colour || product.colour || '—')}</span></span>
            <span><small>Size</small>${sizeSelect(item, 'size')}</span>
            <span><small>Each</small><span class="line-meta-value">${money(item.price)}</span></span>
          </div>
          <div class="line-actions">
            <div class="stepper" role="group" aria-label="Quantity for ${esc(item.name)}">
              <button type="button" data-qty="-1" aria-label="Decrease quantity"${item.quantity <= 1 ? ' disabled' : ''}>−</button>
              <input type="number" min="1" max="${MAX_QTY}" value="${item.quantity}" inputmode="numeric" data-qty-input aria-label="Quantity">
              <button type="button" data-qty="1" aria-label="Increase quantity"${item.quantity >= MAX_QTY ? ' disabled' : ''}>+</button>
            </div>
            <button type="button" class="text-button" data-save>Save for later</button>
            <button type="button" class="delete-button" data-remove aria-label="Delete ${esc(item.name)} from your bag">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>
              Delete
            </button>
          </div>
        </div>
      </li>`;
    }).join('');
  }

  function renderSaved() {
    const block = $('[data-saved-block]');
    block.hidden = !saved.length;
    $('[data-saved-count]').textContent = saved.length ? `(${saved.length})` : '';
    $('[data-saved-items]').innerHTML = saved.map(item => `<li class="saved-item" data-key="${esc(keyOf(item))}">
        ${thumb(item.productId, item.name)}
        <div>
          <h3>${esc(item.name)}</h3>
          <p>${esc(item.size)} · ${esc(item.colour || '')} · ${money(item.price)}</p>
          <div class="saved-actions">
            <button type="button" class="ghost-button small" data-move>Move to bag</button>
            <button type="button" class="text-button" data-forget>Remove</button>
          </div>
        </div>
      </li>`).join('');
  }

  function renderSummary() {
    const t = totals();
    const n = count(cart);
    $$('[data-cart-count]').forEach(el => { el.textContent = n; });
    $('[data-hero-count]').textContent = plural(n, 'PIECE');
    $('[data-sub-count]').textContent = n ? `(${plural(n, 'item')})` : '';
    $('[data-subtotal]').textContent = money(t.subtotal);
    $('[data-discount-row]').hidden = !t.discount;
    $('[data-discount]').textContent = '−' + money(t.discount);
    $('[data-discount-label]').textContent = t.promoValid ? prefs.promo : '';
    $('[data-shipping]').textContent = !cart.length ? '—' : t.shipping === 0 ? 'Free' : money(t.shipping);
    $('[data-gift-row]').hidden = !t.gift;
    $('[data-total]').textContent = money(t.total);

    const saving = t.discount + t.savedShipping;
    const savings = $('[data-savings]');
    savings.hidden = !(cart.length && saving > 0);
    savings.textContent = `You're saving ${money(saving)} on this order.`;

    // Delivery option prices reflect free shipping when it applies
    $('[data-ship-price="standard"]').textContent = cart.length && (t.afterDiscount >= FREE_SHIPPING_AT || (t.promoValid && t.promo.type === 'shipping')) ? 'Free' : money(SHIPPING.standard.price);
    $('[data-ship-price="express"]').textContent = t.promoValid && t.promo.type === 'shipping' ? 'Free' : money(SHIPPING.express.price);
    $('[data-eta="standard"]').textContent = deliveryWindow('standard');
    $('[data-eta="express"]').textContent = deliveryWindow('express');
    $('[data-arrival]').textContent = deliveryWindow(prefs.shipping);

    // Free-shipping meter
    const left = Math.max(0, FREE_SHIPPING_AT - t.afterDiscount);
    const pct = Math.min(100, (t.afterDiscount / FREE_SHIPPING_AT) * 100);
    $('[data-ship-meter]').hidden = !cart.length;
    $('[data-ship-meter]').classList.toggle('is-complete', left === 0);
    $('[data-ship-fill]').style.width = pct + '%';
    $('[data-ship-meter] [role="progressbar"]').setAttribute('aria-valuenow', Math.round(pct));
    $('[data-ship-text]').innerHTML = left === 0
      ? '<span>✦</span> You\'ve unlocked <strong>complimentary standard shipping</strong>.'
      : `You're <strong>${money(left)}</strong> away from complimentary standard shipping.`;

    // Promo feedback stays accurate as the bag changes
    const fb = $('[data-promo-feedback]');
    if (prefs.promo && t.promo) {
      fb.className = 'promo-feedback ' + (t.promoValid ? 'ok' : 'warn');
      fb.innerHTML = t.promoValid
        ? `<strong>${esc(prefs.promo)}</strong> applied · ${esc(t.promo.label)} <button type="button" class="text-button" data-promo-remove>Remove</button>`
        : `<strong>${esc(prefs.promo)}</strong> needs a subtotal of ${money(t.promo.min)}. Add ${money(t.promo.min - t.subtotal)} more. <button type="button" class="text-button" data-promo-remove>Remove</button>`;
    }

    $('[data-empty]').hidden = cart.length > 0;
    $('[data-clear-bag]').hidden = cart.length < 2;
    $('[data-checkout]').disabled = !cart.length;
    $('.bag-summary').classList.toggle('is-empty', !cart.length);
  }

  function renderPairs() {
    const grid = $('[data-pair-grid]');
    const inBag = new Set([...cart, ...saved].map(i => i.productId));
    const categories = new Set(cart.map(i => byId[i.productId]?.category));
    const groups = new Set(cart.map(i => byId[i.productId]?.group));
    // Prefer different categories from the same wardrobe (women's / men's / unisex)
    const scored = catalog.filter(p => !inBag.has(p.id)).map(p => ({
      p, score: (groups.has(p.group) || p.group === 'Unisex' ? 2 : 0) + (categories.has(p.category) ? -1 : 1) + ((parseInt(numberOf(p.id), 10) * 7) % 5) / 10
    }));
    scored.sort((a, b) => b.score - a.score);
    const picks = [];
    const usedCats = new Set();
    for (const { p } of scored) { if (picks.length >= 4) break; if (!usedCats.has(p.category)) { picks.push(p); usedCats.add(p.category); } }
    for (const { p } of scored) { if (picks.length >= 4) break; if (!picks.includes(p)) picks.push(p); }

    $('[data-pair-section]').hidden = !picks.length;
    grid.innerHTML = picks.map(p => `<article class="pair-card" data-id="${p.id}">
        <a class="product-image" href="shop.html#${p.id}">
          <img src="${imageOf(p.id)}" alt="${esc(p.name)} in ${esc(p.colour)}" loading="lazy" onerror="this.parentElement.classList.add('image-missing');this.remove();">
          <span class="image-placeholder"><span>VÉLORA</span></span>
          <span class="product-number">${numberOf(p.id)}</span>
        </a>
        <div class="product-info">
          <div><p class="product-category">${esc(p.category)}</p><h3>${esc(p.name)}</h3><p class="product-colour">Colour: ${esc(p.colour)}</p></div>
          <p class="price">${money(p.price)}</p>
        </div>
        <div class="quick-add">
          ${p.sizes.length > 1
            ? `<label class="visually-hidden" for="qa-${p.id}">Size</label><select id="qa-${p.id}" class="mini-select" data-qa-size><option value="">Size</option>${p.sizes.map(s => `<option>${esc(s)}</option>`).join('')}</select>`
            : `<input type="hidden" data-qa-size value="${esc(p.sizes[0] || 'One Size')}">`}
          <button type="button" class="ghost-button small" data-quick-add>Add to cart</button>
        </div>
      </article>`).join('');
  }

  function render() { renderItems(); renderSaved(); renderSummary(); renderPairs(); }

  /* ---------- Cart actions ---------- */
  const findIndex = key => cart.findIndex(i => keyOf(i) === key);

  function commit({ items = true } = {}) {
    persist();
    if (items) { renderItems(); renderSaved(); renderPairs(); }
    renderSummary();
    bumpBadge();
  }

  function bumpBadge() {
    if (reduceMotion) return;
    $$('.nav-count').forEach(el => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); });
  }

  function setQuantity(key, qty) {
    const i = findIndex(key); if (i < 0) return;
    const q = Math.min(MAX_QTY, Math.max(1, Math.round(Number(qty) || 1)));
    if (q === MAX_QTY && Number(qty) > MAX_QTY) toast(`A maximum of ${MAX_QTY} per piece.`);
    cart[i].quantity = q;
    persist();
    // Update just this row so focus stays on the stepper
    const row = list.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (row) {
      row.querySelector('[data-qty-input]').value = q;
      row.querySelector('[data-qty="-1"]').disabled = q <= 1;
      row.querySelector('[data-qty="1"]').disabled = q >= MAX_QTY;
      row.querySelector('.line-total').textContent = money(cart[i].price * q);
    }
    renderSummary(); bumpBadge();
  }

  function animateOut(row, done) {
    if (!row || reduceMotion) return done();
    row.style.height = row.offsetHeight + 'px';
    row.classList.add('is-leaving');
    requestAnimationFrame(() => { row.style.height = '0px'; });
    setTimeout(done, 380);
  }

  function removeItem(key) {
    const i = findIndex(key); if (i < 0) return;
    const row = list.querySelector(`[data-key="${CSS.escape(key)}"]`);
    const [item] = cart.splice(i, 1);
    animateOut(row, () => {
      commit();
      toast(`${item.name} removed.`, () => { cart.splice(Math.min(i, cart.length), 0, item); commit(); toast(`${item.name} restored.`); });
      focusAfterChange(i);
    });
  }

  function saveForLater(key) {
    const i = findIndex(key); if (i < 0) return;
    const row = list.querySelector(`[data-key="${CSS.escape(key)}"]`);
    const [item] = cart.splice(i, 1);
    if (!saved.some(s => keyOf(s) === key)) saved.unshift({ ...item, quantity: 1 });
    animateOut(row, () => { commit(); toast(`${item.name} saved for later.`); focusAfterChange(i); });
  }

  function addToCart(entry, qty = 1) {
    const existing = cart.find(i => keyOf(i) === keyOf(entry));
    if (existing) existing.quantity = Math.min(MAX_QTY, existing.quantity + qty);
    else cart.push({ productId: entry.productId, name: entry.name, price: entry.price, size: entry.size, colour: entry.colour, quantity: qty });
  }

  function changeSize(key, newSize) {
    const i = findIndex(key); if (i < 0) return;
    const item = cart[i];
    const target = cart.find(c => c.productId === item.productId && c.size === newSize);
    if (target) {   // same piece already in this size: merge the lines
      target.quantity = Math.min(MAX_QTY, target.quantity + item.quantity);
      cart.splice(i, 1);
      toast(`Merged with your ${newSize} ${item.name}.`);
    } else {
      item.size = newSize;
      toast(`Size updated to ${newSize}.`);
    }
    commit();
  }

  function focusAfterChange(index) {
    const rows = $$('.line-item', list);
    const next = rows[Math.min(index, rows.length - 1)];
    (next?.querySelector('[data-remove]') || $('[data-empty] a') || list).focus({ preventScroll: true });
  }

  /* ---------- Events: bag ---------- */
  list.addEventListener('click', e => {
    const row = e.target.closest('.line-item'); if (!row) return;
    const key = row.dataset.key;
    const step = e.target.closest('[data-qty]');
    if (step) { const i = findIndex(key); setQuantity(key, cart[i].quantity + Number(step.dataset.qty)); }
    if (e.target.closest('[data-remove]')) confirmRemove(key, e.target.closest('[data-remove]'));
    if (e.target.closest('[data-save]')) saveForLater(key);
    if (e.target.closest('[data-details]')) openDetails(key, e.target.closest('[data-details]'));
  });

  /* ---------- Item details dialog ---------- */
  const itemDialog = $('[data-item-dialog]');
  let detailsKey = null, detailsTrigger = null;
  function openDetails(key, trigger) {
    const item = cart.find(i => keyOf(i) === key); if (!item) return;
    const p = byId[item.productId] || {};
    detailsKey = key; detailsTrigger = trigger;
    $('[data-item-image]').innerHTML = `<img src="${imageOf(item.productId)}" alt="${esc(item.name)} in ${esc(item.colour || p.colour || '')}" onerror="this.parentElement.classList.add('image-missing');this.remove();"><span class="image-placeholder"><span>VÉLORA</span></span>`;
    $('[data-item-category]').textContent = [p.category, p.group].filter(Boolean).join(' · ') || 'VÉLORA';
    $('[data-item-name]').textContent = item.name;
    $('[data-item-number]').textContent = numberOf(item.productId);
    $('[data-item-colour]').textContent = item.colour || p.colour || '—';
    $('[data-item-size]').textContent = item.size;
    $('[data-item-qty]').textContent = item.quantity;
    $('[data-item-price]').textContent = money(item.price);
    $('[data-item-delivery]').textContent = `${prefs.shipping === 'express' ? 'Express' : 'Standard'} · ${deliveryWindow(prefs.shipping)}`;
    $('[data-item-total]').textContent = money(item.price * item.quantity);
    $('[data-item-shop]').href = `shop.html#${item.productId}`;
    if (typeof itemDialog.showModal === 'function') itemDialog.showModal(); else itemDialog.setAttribute('open', '');
    $('[data-item-close]').focus();
  }
  const closeDetails = () => { itemDialog.close ? itemDialog.close() : itemDialog.removeAttribute('open'); };
  $('[data-item-close]').addEventListener('click', closeDetails);
  itemDialog.addEventListener('click', e => { if (e.target === itemDialog) closeDetails(); });
  itemDialog.addEventListener('close', () => { if (detailsTrigger && document.contains(detailsTrigger)) detailsTrigger.focus(); });
  $('[data-item-delete]').addEventListener('click', () => {
    const key = detailsKey, trigger = detailsTrigger; detailsTrigger = null; closeDetails();
    if (key) confirmRemove(key, trigger);
  });

  /* ---------- Confirm before deleting ---------- */
  const confirmDialog = $('[data-confirm-dialog]');
  let pendingKey = null, confirmTrigger = null;
  function confirmRemove(key, trigger) {
    const item = cart.find(i => keyOf(i) === key); if (!item) return;
    pendingKey = key; confirmTrigger = trigger;
    $('[data-confirm-text]').textContent = `${item.name} (${item.size}${item.quantity > 1 ? ', × ' + item.quantity : ''}) will be removed from your bag.`;
    if (typeof confirmDialog.showModal === 'function') confirmDialog.showModal(); else confirmDialog.setAttribute('open', '');
    $('[data-confirm-no]').focus();   // safe default: keeping the item
  }
  const closeConfirm = () => { confirmDialog.close ? confirmDialog.close() : confirmDialog.removeAttribute('open'); };
  $('[data-confirm-no]').addEventListener('click', closeConfirm);
  confirmDialog.addEventListener('click', e => { if (e.target === confirmDialog) closeConfirm(); });
  confirmDialog.addEventListener('close', () => {
    if (pendingKey === null && !confirmTrigger) return;
    const t = confirmTrigger; pendingKey = null; confirmTrigger = null;
    if (t && document.contains(t)) t.focus();
  });
  $('[data-confirm-yes]').addEventListener('click', () => {
    const key = pendingKey; pendingKey = null; confirmTrigger = null; closeConfirm();
    if (key) removeItem(key);
  });
  list.addEventListener('change', e => {
    const row = e.target.closest('.line-item'); if (!row) return;
    if (e.target.matches('[data-qty-input]')) setQuantity(row.dataset.key, e.target.value);
    if (e.target.matches('[data-size]')) changeSize(row.dataset.key, e.target.value);
  });
  list.addEventListener('keydown', e => {
    if (e.target.matches('[data-qty-input]') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });

  /* ---------- Events: saved for later ---------- */
  $('[data-saved-items]').addEventListener('click', e => {
    const row = e.target.closest('.saved-item'); if (!row) return;
    const idx = saved.findIndex(s => keyOf(s) === row.dataset.key); if (idx < 0) return;
    if (e.target.closest('[data-move]')) {
      const [item] = saved.splice(idx, 1); addToCart(item); commit();
      toast(`${item.name} moved to your bag.`);
    }
    if (e.target.closest('[data-forget]')) {
      const [item] = saved.splice(idx, 1); commit();
      toast(`${item.name} removed from saved.`, () => { saved.splice(idx, 0, item); commit(); });
    }
  });

  /* ---------- Events: clear bag ---------- */
  const confirmBox = $('[data-clear-confirm]');
  $('[data-clear-bag]').addEventListener('click', () => { confirmBox.hidden = false; $('[data-clear-yes]').focus(); });
  $('[data-clear-no]').addEventListener('click', () => { confirmBox.hidden = true; $('[data-clear-bag]').focus(); });
  $('[data-clear-yes]').addEventListener('click', () => {
    const backup = cart.slice(); cart = []; confirmBox.hidden = true; commit();
    toast('Your bag has been cleared.', () => { cart = backup; commit(); toast('Your pieces are back.'); });
  });

  /* ---------- Events: recommendations ---------- */
  $('[data-pair-grid]').addEventListener('click', e => {
    const btn = e.target.closest('[data-quick-add]'); if (!btn) return;
    const card = btn.closest('.pair-card');
    const p = byId[card.dataset.id];
    const sizeEl = card.querySelector('[data-qa-size]');
    if (!sizeEl.value) { sizeEl.classList.add('needs-size'); sizeEl.focus(); toast('Please choose a size first.'); return; }
    addToCart({ productId: p.id, name: p.name, price: p.price, size: sizeEl.value, colour: p.colour });
    commit();
    toast(`${p.name} (${sizeEl.value}) added to your bag.`);
    const newRow = list.querySelector(`[data-key="${CSS.escape(p.id + '__' + sizeEl.value)}"]`);
    if (newRow && !reduceMotion) { newRow.classList.add('is-new'); newRow.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });
  $('[data-pair-grid]').addEventListener('change', e => { if (e.target.matches('[data-qa-size]')) e.target.classList.remove('needs-size'); });

  /* ---------- Events: summary ---------- */
  $$('input[name="shipping"]').forEach(r => {
    r.checked = r.value === prefs.shipping;
    r.addEventListener('change', () => { prefs.shipping = r.value; commit({ items: false }); });
  });

  const giftBox = $('[data-gift]');
  const giftNote = $('[data-gift-note]');
  const giftMsg = $('#gift-message');
  const giftCounter = $('[data-gift-counter]');
  giftBox.checked = !!prefs.gift; giftNote.hidden = !prefs.gift; giftMsg.value = prefs.giftMessage || '';
  giftCounter.textContent = `${giftMsg.value.length}/150`;
  giftBox.addEventListener('change', () => { prefs.gift = giftBox.checked; giftNote.hidden = !giftBox.checked; commit({ items: false }); if (giftBox.checked) giftMsg.focus(); });
  giftMsg.addEventListener('input', () => { prefs.giftMessage = giftMsg.value; giftCounter.textContent = `${giftMsg.value.length}/150`; persist(); });

  const promoInput = $('#promo-code');
  const promoFb = $('[data-promo-feedback]');
  $('[data-promo-form]').addEventListener('submit', e => {
    e.preventDefault();
    const code = promoInput.value.trim().toUpperCase();
    if (!code) { promoFb.className = 'promo-feedback warn'; promoFb.textContent = 'Enter a code to apply.'; return; }
    if (!PROMOS[code]) {
      promoFb.className = 'promo-feedback warn'; promoFb.textContent = `"${code}" isn't a valid code.`;
      promoInput.classList.remove('shake'); void promoInput.offsetWidth; promoInput.classList.add('shake');
      return;
    }
    prefs.promo = code; promoInput.value = '';
    commit({ items: false });
    if (totals().promoValid) toast(`${code} applied.`);
  });
  promoFb.addEventListener('click', e => {
    if (!e.target.closest('[data-promo-remove]')) return;
    prefs.promo = ''; promoFb.textContent = ''; promoFb.className = 'promo-feedback';
    commit({ items: false }); promoInput.focus();
  });

  /* ---------- Proceed to standalone checkout page ---------- */
  $('[data-checkout]').addEventListener('click', () => {
    if (!cart.length) return;
    persist();
    window.location.href = 'checkout.html';
  });

  /* ---------- Keep tabs in sync (e.g. adding in the shop in another tab) ---------- */
  window.addEventListener('storage', e => {
    if (![CART_KEY, SAVED_KEY].includes(e.key)) return;
    cart = clean(read(CART_KEY, [])); saved = clean(read(SAVED_KEY, []));
    render();
  });

  render();
})();
