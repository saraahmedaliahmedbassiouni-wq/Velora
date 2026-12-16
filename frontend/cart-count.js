/* VÉLORA shared cart counter — fills every [data-cart-count] with the number of
   pieces in the bag and keeps it in sync if the cart changes in another tab. */
(() => {
  const update = () => {
    let count = 0;
    try { count = (JSON.parse(localStorage.getItem('veloraCart')) || []).reduce((n, i) => n + (Number(i.quantity) || 0), 0); } catch {}
    document.querySelectorAll('[data-cart-count]').forEach(el => { el.textContent = count; });
  };
  window.addEventListener('storage', e => { if (e.key === 'veloraCart') update(); });
  update();
})();
