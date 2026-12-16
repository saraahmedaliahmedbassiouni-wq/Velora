/* VÉLORA standalone checkout page — front-end demo using localStorage.
   Shares 'veloraCart', 'veloraCartPrefs', 'veloraCheckoutDetails', and 'veloraOrders' with cart.js. */
(async () => {
  await (window.VELORA_PRODUCTS_READY || Promise.resolve([]));
  const {
    CART_KEY, PREFS_KEY, ORDERS_KEY, DETAILS_KEY,
    SHIPPING, PROMOS,
    read, write, cleanCart, readPrefs,
    money, imageOf, numberOf, esc, count, plural,
    deliveryWindow, computeTotals
  } = window.VELORA_STORE;

  const catalog = window.VELORA_PRODUCTS || [];
  const byId = Object.fromEntries(catalog.map(p => [p.id, p]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  let cart = cleanCart(read(CART_KEY, []));
  let prefs = readPrefs();
  let orderPlaced = false;

  const form = $('[data-checkout-form]');
  const layoutEl = $('[data-checkout-layout]');
  const emptyEl = $('[data-checkout-empty]');
  const confirmedEl = $('[data-confirmed]');
  const steps = $$('.bag-steps li');
  const toastBox = $('[data-toast]');

  const persistPrefs = () => write(PREFS_KEY, prefs);

  function toast(message) {
    toastBox.textContent = message;
    toastBox.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => toastBox.classList.remove('show'), 2800);
  }

  function setStep(name) {
    const order = ['bag', 'details', 'confirmed'];
    const targetIdx = order.indexOf(name);
    steps.forEach(li => {
      const idx = order.indexOf(li.dataset.step);
      li.classList.toggle('is-active', idx === targetIdx);
      li.classList.toggle('is-done', idx < targetIdx);
    });
  }

  /* ---------- Render Items & Summary ---------- */
  function renderItems() {
    const list = $('[data-co-items]');
    list.innerHTML = cart.map(item => {
      const p = byId[item.productId] || {};
      const colour = item.colour || p.colour || '—';
      return `<li class="co-item">
        <div class="co-item-thumb">
          <img src="${imageOf(item.productId)}" alt="${esc(item.name)}" loading="lazy" onerror="this.parentElement.classList.add('image-missing');this.remove();">
          <span class="image-placeholder"><span>V</span></span>
          <span class="co-item-qty" aria-label="Quantity ${item.quantity}">${item.quantity}</span>
        </div>
        <div class="co-item-info">
          <h3>${esc(item.name)}</h3>
          <p>${esc(item.size)} · ${esc(colour)}${numberOf(item.productId) ? ' · #' + esc(numberOf(item.productId)) : ''}</p>
        </div>
        <span class="co-item-price">${money(item.price * item.quantity)}</span>
      </li>`;
    }).join('');
  }

  function renderSummary() {
    const t = computeTotals(cart, prefs);
    const n = count(cart);

    $$('[data-cart-count]').forEach(el => { el.textContent = n; });
    if (!orderPlaced) {
      $('[data-hero-count]').textContent = plural(n, 'PIECE');
    }
    $('[data-summary-count]').textContent = n ? `(${n})` : '';
    $('[data-sub-count]').textContent = n ? `(${plural(n, 'item')})` : '';
    $('[data-subtotal]').textContent = money(t.subtotal);

    $('[data-discount-row]').hidden = !t.discount;
    $('[data-discount]').textContent = '−' + money(t.discount);
    $('[data-discount-label]').textContent = t.promoValid ? prefs.promo : '';

    $('[data-shipping]').textContent = !cart.length ? '—' : t.shipping === 0 ? 'Free' : money(t.shipping);
    $('[data-gift-row]').hidden = !t.gift;
    $('[data-total]').textContent = money(t.total);
    $('[data-place-total]').textContent = '· ' + money(t.total);

    const saving = t.discount + t.savedShipping;
    const savingsEl = $('[data-savings]');
    savingsEl.hidden = !(cart.length && saving > 0);
    savingsEl.textContent = `You're saving ${money(saving)} on this order.`;

    const freeStd = cart.length && (t.afterDiscount >= 100 || (t.promoValid && t.promo.type === 'shipping'));
    $('[data-ship-price="standard"]').textContent = freeStd ? 'Free' : money(SHIPPING.standard.price);
    $('[data-ship-price="express"]').textContent = t.promoValid && t.promo.type === 'shipping' ? 'Free' : money(SHIPPING.express.price);
    $('[data-eta="standard"]').textContent = deliveryWindow('standard');
    $('[data-eta="express"]').textContent = deliveryWindow('express');
    $('[data-arrival]').textContent = deliveryWindow(prefs.shipping);

    const fb = $('[data-promo-feedback]');
    if (prefs.promo && t.promo) {
      fb.className = 'promo-feedback ' + (t.promoValid ? 'ok' : 'warn');
      fb.innerHTML = t.promoValid
        ? `<strong>${esc(prefs.promo)}</strong> applied · ${esc(t.promo.label)} <button type="button" class="text-button" data-promo-remove>Remove</button>`
        : `<strong>${esc(prefs.promo)}</strong> needs a subtotal of ${money(t.promo.min)}. Add ${money(t.promo.min - t.subtotal)} more. <button type="button" class="text-button" data-promo-remove>Remove</button>`;
    } else {
      fb.className = 'promo-feedback';
      fb.textContent = '';
    }
  }

  function syncView() {
    if (orderPlaced) {
      emptyEl.hidden = true;
      layoutEl.hidden = true;
      confirmedEl.hidden = false;
      setStep('confirmed');
      renderSummary();
      return;
    }
    const hasItems = cart.length > 0;
    emptyEl.hidden = hasItems;
    layoutEl.hidden = !hasItems;
    confirmedEl.hidden = true;
    setStep(hasItems ? 'details' : 'bag');
    if (hasItems) renderItems();
    renderSummary();
  }

  /* ---------- Delivery & Gift Controls ---------- */
  $$('input[name="shipping"]').forEach(radio => {
    radio.checked = radio.value === prefs.shipping;
    radio.addEventListener('change', () => {
      prefs.shipping = radio.value;
      persistPrefs();
      renderSummary();
    });
  });

  const giftBox = $('[data-gift]');
  const giftNote = $('[data-gift-note]');
  const giftMsg = $('#gift-message');
  const giftCounter = $('[data-gift-counter]');

  giftBox.checked = !!prefs.gift;
  giftNote.hidden = !prefs.gift;
  giftMsg.value = prefs.giftMessage || '';
  giftCounter.textContent = `${giftMsg.value.length}/150`;

  giftBox.addEventListener('change', () => {
    prefs.gift = giftBox.checked;
    giftNote.hidden = !giftBox.checked;
    persistPrefs();
    renderSummary();
    if (giftBox.checked) giftMsg.focus();
  });
  giftMsg.addEventListener('input', () => {
    prefs.giftMessage = giftMsg.value;
    giftCounter.textContent = `${giftMsg.value.length}/150`;
    persistPrefs();
  });

  /* ---------- Promo Code ---------- */
  const promoInput = $('#promo-code');
  const promoFb = $('[data-promo-feedback]');
  $('[data-promo-form]').addEventListener('submit', e => {
    e.preventDefault();
    const code = promoInput.value.trim().toUpperCase();
    if (!code) {
      promoFb.className = 'promo-feedback warn';
      promoFb.textContent = 'Enter a code to apply.';
      return;
    }
    if (!PROMOS[code]) {
      promoFb.className = 'promo-feedback warn';
      promoFb.textContent = `"${code}" isn't a valid code.`;
      promoInput.classList.remove('shake');
      void promoInput.offsetWidth;
      promoInput.classList.add('shake');
      return;
    }
    prefs.promo = code;
    promoInput.value = '';
    persistPrefs();
    renderSummary();
    if (computeTotals(cart, prefs).promoValid) toast(`${code} applied.`);
  });
  promoFb.addEventListener('click', e => {
    if (!e.target.closest('[data-promo-remove]')) return;
    prefs.promo = '';
    persistPrefs();
    renderSummary();
    promoInput.focus();
  });

  /* ---------- Payment Method Tabs & Formatting ---------- */
  const payPanels = $$('[data-pay-panel]');
  const currentPayment = () => form.elements.paymentMethod.value || 'card';

  function updatePaymentPanels() {
    const selected = currentPayment();
    payPanels.forEach(panel => {
      const active = panel.dataset.payPanel === selected;
      panel.hidden = !active;
      panel.querySelectorAll('input, select').forEach(el => {
        if (!active) {
          el.closest('.field')?.classList.remove('has-error');
          const err = el.closest('.field')?.querySelector('.field-error');
          if (err) err.textContent = '';
        }
      });
    });
  }
  $$('input[name="paymentMethod"]').forEach(r => r.addEventListener('change', updatePaymentPanels));
  updatePaymentPanels();

  const cardNumInput = $('#co-card-number');
  const cardBrandEl = $('[data-card-brand]');
  const cardExpInput = $('#co-card-expiry');
  const cardCvvInput = $('#co-card-cvv');

  function detectCardBrand(digits) {
    if (/^4/.test(digits)) return 'VISA';
    if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
    if (/^3[47]/.test(digits)) return 'AMEX';
    if (/^5078/.test(digits)) return 'MEEZA';
    return 'CARD';
  }

  cardNumInput.addEventListener('input', () => {
    const digits = cardNumInput.value.replace(/\D/g, '').slice(0, 16);
    cardNumInput.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    cardBrandEl.textContent = detectCardBrand(digits);
  });

  cardExpInput.addEventListener('input', () => {
    const digits = cardExpInput.value.replace(/\D/g, '').slice(0, 4);
    cardExpInput.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  });

  cardCvvInput.addEventListener('input', () => {
    cardCvvInput.value = cardCvvInput.value.replace(/\D/g, '').slice(0, 4);
  });

  /* ---------- Prefill Saved Customer Details ---------- */
  const lastDetails = read(DETAILS_KEY, {});
  ['name', 'email', 'phone', 'country', 'city', 'address', 'apt', 'postal'].forEach(k => {
    if (lastDetails[k] && form.elements[k] && !form.elements[k].value) {
      form.elements[k].value = lastDetails[k];
    }
  });

  /* ---------- Validation ---------- */
  const errorMessages = {
    name: 'Please enter your full name (at least 3 characters).',
    email: 'Please enter a valid email address.',
    phone: 'Please enter a valid phone number (at least 7 digits).',
    country: 'Please choose a country.',
    city: 'Please enter your city.',
    address: 'Please enter your street address (at least 6 characters).',
    cardName: 'Please enter the name shown on your card.',
    cardNumber: 'Please enter a valid 13–16 digit card number.',
    cardExpiry: 'Enter a valid future expiry date (MM/YY).',
    cardCvv: 'Enter the 3 or 4 digit security code.',
    walletHandle: 'Please enter your wallet handle or mobile number.'
  };

  function validateField(el) {
    const panel = el.closest('[data-pay-panel]');
    if (panel && panel.hidden) return true;

    const val = el.value.trim();
    let ok = true;

    if (el.name === 'name' || el.name === 'cardName') ok = val.length >= 3;
    else if (el.name === 'email') ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
    else if (el.name === 'phone') ok = /^[0-9+\s\-()]{7,}$/.test(val) && val.replace(/\D/g, '').length >= 7;
    else if (el.name === 'country') ok = val.length > 0;
    else if (el.name === 'city') ok = val.length >= 2;
    else if (el.name === 'address') ok = val.length >= 6;
    else if (el.name === 'cardNumber') {
      const digits = val.replace(/\D/g, '');
      ok = digits.length >= 13 && digits.length <= 16;
    } else if (el.name === 'cardExpiry') {
      const m = /^(\d{2})\/(\d{2})$/.exec(val);
      if (!m) ok = false;
      else {
        const month = Number(m[1]);
        const year = 2000 + Number(m[2]);
        const now = new Date();
        ok = month >= 1 && month <= 12 && (year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1));
      }
    } else if (el.name === 'cardCvv') {
      ok = /^\d{3,4}$/.test(val);
    } else if (el.name === 'walletHandle') {
      ok = val.length >= 4;
    }

    const field = el.closest('.field');
    if (field) {
      field.classList.toggle('has-error', !ok);
      el.setAttribute('aria-invalid', String(!ok));
      const err = field.querySelector('.field-error');
      if (err) err.textContent = ok ? '' : (errorMessages[el.name] || 'Please check this field.');
    }
    return ok;
  }

  form.addEventListener('blur', e => {
    if (e.target.matches('input, select') && (e.target.value || e.target.required)) {
      validateField(e.target);
    }
  }, true);

  form.addEventListener('input', e => {
    if (e.target.closest('.has-error')) validateField(e.target);
  });

  /* ---------- Receipt Rendering & Order Submission ---------- */
  function recapHTML(items, t, shippingMethod, giftMsgText) {
    return `<ul>${items.map(i => `<li><span>${esc(i.name)} <small>${esc(i.size)} × ${i.quantity}</small></span><span>${money(i.price * i.quantity)}</span></li>`).join('')}</ul>
      <p><span>Subtotal</span><span>${money(t.subtotal)}</span></p>
      ${t.discount ? `<p><span>Discount</span><span>−${money(t.discount)}</span></p>` : ''}
      <p><span>Delivery (${esc(SHIPPING[shippingMethod].label)})</span><span>${t.shipping ? money(t.shipping) : 'Free'}</span></p>
      ${t.gift ? `<p><span>Gift wrap${giftMsgText ? ' (“' + esc(giftMsgText) + '”)' : ''}</span><span>${money(t.gift)}</span></p>` : ''}
      <p class="recap-total"><span>Total</span><span>${money(t.total)}</span></p>`;
  }

  function paymentSummaryLabel(method, data) {
    if (method === 'cod') return 'Cash on Delivery';
    if (method === 'wallet') return `${data.walletProvider || 'Digital Wallet'} (${data.walletHandle})`;
    const digits = (data.cardNumber || '').replace(/\D/g, '');
    const brand = detectCardBrand(digits);
    return `${brand} ending in ${digits.slice(-4) || '••••'}`;
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!cart.length) { syncView(); return; }

    const fieldsToCheck = $$('input, select', form).filter(el => {
      if (el.type === 'radio' || el.type === 'checkbox') return false;
      const panel = el.closest('[data-pay-panel]');
      return !panel || !panel.hidden;
    });

    const results = fieldsToCheck.map(validateField);
    if (results.includes(false)) {
      const firstBad = fieldsToCheck[results.indexOf(false)];
      firstBad.focus();
      toast('Please review the highlighted fields.');
      return;
    }

    const data = Object.fromEntries(new FormData(form));
    const method = currentPayment();
    const t = computeTotals(cart, prefs);
    const orderNo = 'VL-' + Date.now().toString(36).toUpperCase().slice(-6);
    const placedAt = new Date();
    const eta = deliveryWindow(prefs.shipping);
    const payLabel = paymentSummaryLabel(method, data);

    write(DETAILS_KEY, {
      name: data.name.trim(),
      email: data.email.trim(),
      phone: data.phone.trim(),
      country: data.country,
      city: data.city.trim(),
      address: data.address.trim(),
      apt: (data.apt || '').trim(),
      postal: (data.postal || '').trim()
    });

    const order = {
      orderNo,
      date: placedAt.toISOString(),
      items: cart,
      totals: t,
      shipping: prefs.shipping,
      payment: payLabel,
      gift: prefs.gift ? (prefs.giftMessage || 'Signature ribbon') : null,
      customer: {
        name: data.name.trim(),
        email: data.email.trim(),
        phone: data.phone.trim(),
        country: data.country,
        city: data.city.trim(),
        address: data.address.trim(),
        apt: (data.apt || '').trim(),
        postal: (data.postal || '').trim(),
        notes: (data.notes || '').trim()
      }
    };
    const orders = read(ORDERS_KEY, []);
    orders.unshift(order);
    write(ORDERS_KEY, orders.slice(0, 20));

    // Populate Step 03 confirmation receipt
    $('[data-hero-count]').textContent = 'ORDER CONFIRMED';
    $('[data-hero-title]').innerHTML = 'Thank you for<br><em>your order.</em>';
    $('[data-hero-copy]').textContent = `Reference ${orderNo} has been recorded for your VÉLORA wardrobe.`;

    $('[data-confirm-name]').textContent = data.name.trim().split(/\s+/)[0];
    $('[data-order-number]').textContent = orderNo;
    $('[data-confirm-date]').textContent = placedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    $('[data-confirm-eta]').textContent = eta;

    const fullAddress = [data.address.trim(), (data.apt || '').trim(), data.city.trim(), (data.postal || '').trim(), data.country]
      .filter(Boolean).join(', ');
    $('[data-confirm-shipping]').innerHTML = `
      <div><dt>Recipient</dt><dd>${esc(data.name.trim())}</dd></div>
      <div><dt>Address</dt><dd>${esc(fullAddress)}</dd></div>
      <div><dt>Phone</dt><dd>${esc(data.phone.trim())}</dd></div>
      <div><dt>Email</dt><dd>${esc(data.email.trim())}</dd></div>`;

    $('[data-confirm-meta]').innerHTML = `
      <div><dt>Delivery</dt><dd>${esc(SHIPPING[prefs.shipping].label)} · ${esc(eta)}</dd></div>
      <div><dt>Payment</dt><dd>${esc(payLabel)}</dd></div>
      <div><dt>Gift wrap</dt><dd>${prefs.gift ? 'Yes (+$6)' : 'No'}</dd></div>
      ${data.notes?.trim() ? `<div><dt>Notes</dt><dd>${esc(data.notes.trim())}</dd></div>` : ''}`;

    $('[data-confirm-recap]').innerHTML = recapHTML(cart, t, prefs.shipping, prefs.giftMessage);

    // Clear bag & transient checkout prefs
    cart = [];
    prefs.promo = '';
    prefs.gift = false;
    prefs.giftMessage = '';
    write(CART_KEY, cart);
    persistPrefs();
    orderPlaced = true;
    syncView();

    window.scrollTo({ top: 0, behavior: 'smooth' });
    confirmedEl.focus({ preventScroll: true });
  });

  $('[data-print-receipt]').addEventListener('click', () => window.print());

  /* ---------- Cross-tab Storage Sync ---------- */
  window.addEventListener('storage', e => {
    if (orderPlaced) return;
    if (e.key === CART_KEY) cart = cleanCart(read(CART_KEY, []));
    if (e.key === PREFS_KEY) prefs = readPrefs();
    if ([CART_KEY, PREFS_KEY].includes(e.key)) syncView();
  });

  syncView();
})();
