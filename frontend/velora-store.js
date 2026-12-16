/* Shared VÉLORA cart, promo, shipping, and formatting helpers.
   Used by both cart.js and checkout.js so totals and localStorage state stay identical. */
(() => {
  const CART_KEY = 'veloraCart';
  const SAVED_KEY = 'veloraSaved';
  const PREFS_KEY = 'veloraCartPrefs';
  const ORDERS_KEY = 'veloraOrders';
  const DETAILS_KEY = 'veloraCheckoutDetails';

  const FREE_SHIPPING_AT = 100;
  const SHIPPING = {
    standard: { label: 'Standard', price: 8, days: [3, 5] },
    express:  { label: 'Express',  price: 18, days: [1, 2] }
  };
  const GIFT_WRAP = 6;
  const MAX_QTY = 10;
  const PROMOS = {
    VELORA10:  { label: '10% off',          type: 'percent',  value: 10 },
    WELCOME15: { label: '15% off over $150', type: 'percent',  value: 15, min: 150 },
    FREESHIP:  { label: 'Free delivery',    type: 'shipping' },
    STYLE20:   { label: '$20 off over $120', type: 'fixed',    value: 20, min: 120 }
  };

  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  };
  const cleanCart = list => (Array.isArray(list) ? list : [])
    .filter(i => i && i.productId)
    .map(i => ({
      ...i,
      price: Number(i.price) || 0,
      quantity: Math.min(MAX_QTY, Math.max(1, Number(i.quantity) || 1))
    }));

  const defaultPrefs = () => ({ shipping: 'standard', promo: '', gift: false, giftMessage: '' });
  const readPrefs = () => {
    const raw = Object.assign(defaultPrefs(), read(PREFS_KEY, {}));
    if (!SHIPPING[raw.shipping]) raw.shipping = 'standard';
    return raw;
  };

  const money = v => '$' + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');
  const keyOf = i => `${i.productId}__${i.size}`;
  const imageOf = id => `images/${id}.png`;
  const numberOf = id => (String(id).match(/\d+/) || [''])[0];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const count = list => list.reduce((n, i) => n + i.quantity, 0);
  const plural = (n, word) => {
    if (n === 1) return `${n} ${word}`;
    return `${n} ${word}${word === word.toUpperCase() ? 'S' : 's'}`;
  };

  function deliveryWindow(method) {
    const cfg = SHIPPING[method] || SHIPPING.standard;
    const [a, b] = cfg.days;
    const add = n => {
      const d = new Date();
      let left = n;
      while (left > 0) {
        d.setDate(d.getDate() + 1);
        if (d.getDay() % 6 !== 0) left--;
      }
      return d;
    };
    const fmt = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    return `${fmt(add(a))} – ${fmt(add(b))}`;
  }

  function computeTotals(cart, prefs) {
    const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
    const promo = PROMOS[prefs.promo];
    let discount = 0;
    let promoValid = false;
    if (promo && cart.length && (!promo.min || subtotal >= promo.min)) {
      promoValid = true;
      if (promo.type === 'percent') discount = subtotal * promo.value / 100;
      if (promo.type === 'fixed') discount = Math.min(promo.value, subtotal);
    }
    const afterDiscount = subtotal - discount;
    const method = SHIPPING[prefs.shipping] ? prefs.shipping : 'standard';
    const base = SHIPPING[method].price;
    const freeStandard = method === 'standard' && afterDiscount >= FREE_SHIPPING_AT;
    const freeByPromo = promoValid && promo.type === 'shipping';
    const shipping = !cart.length || freeStandard || freeByPromo ? 0 : base;
    const gift = prefs.gift && cart.length ? GIFT_WRAP : 0;
    const savedShipping = cart.length && shipping === 0 ? base : 0;
    return {
      subtotal,
      discount,
      afterDiscount,
      shipping,
      gift,
      total: afterDiscount + shipping + gift,
      promo,
      promoValid,
      savedShipping
    };
  }

  window.VELORA_STORE = {
    CART_KEY, SAVED_KEY, PREFS_KEY, ORDERS_KEY, DETAILS_KEY,
    FREE_SHIPPING_AT, SHIPPING, GIFT_WRAP, MAX_QTY, PROMOS,
    read, write, cleanCart, defaultPrefs, readPrefs,
    money, keyOf, imageOf, numberOf, esc, count, plural,
    deliveryWindow, computeTotals
  };
})();
