
// VÉLORA about-page interactions.

(() => {
  // Gets the cart items and updates the cart count in the header
  try {
    const items = JSON.parse(localStorage.getItem('veloraCart')) || [];

    const count = items.reduce(
      (n, item) => n + (Number(item.quantity) || 0),
      0
    );

    document.querySelectorAll('[data-cart-count]').forEach(el => {
      el.textContent = count;
    });
  } catch {}

  // Finds the sections that should appear as the visitor scrolls
  const revealItems = document.querySelectorAll(
    '.page-hero, .story-copy, .story-art, .value-card, .about-cta'
  );

  // Checks whether the browser supports scroll observation
  if ('IntersectionObserver' in window) {

    // Watches the selected sections as they enter the screen
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {

          // Makes a section visible when the visitor reaches it
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');

            // Stops watching a section after it becomes visible
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    // Adds the reveal effect to each selected section
    revealItems.forEach(item => {
      item.classList.add('reveal-on-scroll');
      observer.observe(item);
    });

  } else {

    // Shows all sections normally if scroll reveal animation is unsupported
    revealItems.forEach(item => {
      item.classList.add('is-visible');
    });
  }
})();
