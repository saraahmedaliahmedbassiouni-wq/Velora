/* Product metadata for cart and checkout is loaded from MongoDB through the API. */
window.VELORA_PRODUCTS_READY = fetch('/api/products')
  .then(response => { if (!response.ok) throw new Error('Could not load products.'); return response.json(); })
  .then(result => {
    window.VELORA_PRODUCTS = (result.data || []).map(product => ({
      id: product.sku, sku: product.sku, name: product.name, category: product.category,
      group: product.group, colour: product.colour, price: product.price, sizes: product.sizes,
      image: product.image, sizeChart: product.sizeChart, mongoId: product._id
    }));
    return window.VELORA_PRODUCTS;
  })
  .catch(error => { console.error(error); window.VELORA_PRODUCTS = []; return []; });
