/* Shared VÉLORA reveal-on-scroll effect for pages other than About. */
(() => {
  const targets = document.querySelectorAll(
    'main > section, main > .left, main > .right, .product-card, .cart-page, .cart-summary, footer'
  );
  if (!targets.length) return;

  if (!('IntersectionObserver' in window) ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    targets.forEach(item => item.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });

  targets.forEach(item => {
    if (!item.classList.contains('reveal-on-scroll')) {
      item.classList.add('reveal-on-scroll');
      observer.observe(item);
    }
  });
})();
