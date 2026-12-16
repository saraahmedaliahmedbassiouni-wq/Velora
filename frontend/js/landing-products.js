(() => {
  const hero = document.querySelector('.hero-image');
  if (!hero) return;

  fetch('/api/products?featured=true&category=' + encodeURIComponent("Women's Tops"))
    .then(response => {
      if (!response.ok) throw new Error('API request failed');
      return response.json();
    })
    .then(result => {
      const product = (result.data || []).find(p => p.heroImage);
      if (!product) return;
      hero.style.backgroundImage = 'url("' + product.heroImage + '")';
    })
    .catch(error => console.error(error));
})();
