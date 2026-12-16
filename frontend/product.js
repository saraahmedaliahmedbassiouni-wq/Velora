
(() => {

  // Finds the area where the selected product details will appear
  const root = document.getElementById('productDetail');

  // Gets the product ID from the page URL
  const id = new URLSearchParams(location.search).get('id');

  // Prevents special characters in product information from being treated as HTML
  const esc = value =>
    String(value ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  // Displays product prices with two decimal places when needed
  const money = value =>
    '$' + Number(value).toFixed(2).replace(/\.00$/, '');

  // Shows a message if the visitor opens the page without selecting a product
  if (!id) {
    root.textContent = 'No product was selected.';
    return;
  }

  // Requests the selected product's information from the backend
  fetch(`/api/products/${encodeURIComponent(id)}`)
    .then(async response => {
      const result = await response.json();

      // Shows an error if the product could not be found
      if (!response.ok) {
        throw new Error(result.error || 'Product not found.');
      }

      return result.data;
    })

    // Displays the product picture, information, sizes, and price
    .then(p => {
      root.innerHTML = `<div class="product-detail-image"><img src="${esc(p.image)}" alt="${esc(p.name)} in ${esc(p.colour)}"></div><section class="product-detail-copy"><p class="eyebrow">${esc(p.category)} · ${esc(p.group)}</p><h1>${esc(p.name)}</h1><p class="detail-colour">Colour: ${esc(p.colour)}</p><p class="detail-price">${money(p.price)}</p><p class="detail-description">${esc(p.description)}</p>${p.sizeChart?.headers?.length ? `<details class="detail-size-chart"><summary>${esc(p.sizeChart.title || 'VIEW SIZE CHART')}</summary><table><thead><tr>${p.sizeChart.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${p.sizeChart.rows.map(row=>`<tr>${row.map(cell=>`<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>` : `<p class="detail-size-note">${esc(p.sizeChart?.note || '')}</p>`}<label for="detail-size">SELECT SIZE</label><select id="detail-size"><option value="">Choose a size</option>${(p.sizes||[]).map(size=>`<option value="${esc(size)}">${esc(size)}</option>`).join('')}</select><button type="button" id="detail-add">ADD SELECTED SIZE TO CART</button><p id="detail-feedback" role="status" aria-live="polite"></p><p class="detail-stock">${Number(p.stock)>0?'Available':'Currently unavailable'}</p></section>`;

      // Reads the saved cart and displays its total quantity in the header
      document.querySelector('[data-cart-count]').textContent =
        JSON.parse(localStorage.getItem('veloraCart') || '[]')
          .reduce((n, x) => n + (Number(x.quantity) || 0), 0);

      // Adds the selected product and size to the cart when the button is clicked
      document.getElementById('detail-add').addEventListener('click', () => {
        const size = document.getElementById('detail-size').value;
        const feedback = document.getElementById('detail-feedback');

        // Asks the visitor to select a size before adding the product
        if (!size) {
          feedback.textContent = 'Please choose a size first.';
          return;
        }

        // Prevents visitors from adding products that are out of stock
        if (Number(p.stock) <= 0) {
          feedback.textContent = 'This item is currently unavailable.';
          return;
        }

        // Gets the current cart and checks if the same product and size are already there
        const cart = JSON.parse(localStorage.getItem('veloraCart') || '[]');
        const existing = cart.find(
          item => item.productId === p.sku && item.size === size
        );

        // Increases the quantity if the product and size are already in the cart
        if (existing) {
          existing.quantity++;
        } else {
          // Adds a new product to the cart with its details and quantity
          cart.push({
            productId: p.sku,
            name: p.name,
            price: p.price,
            size,
            colour: p.colour,
            quantity: 1
          });
        }

        // Saves the updated cart in the browser
        localStorage.setItem('veloraCart', JSON.stringify(cart));

        // Updates the cart number in the website header
        document.querySelector('[data-cart-count]').textContent =
          cart.reduce((n, x) => n + x.quantity, 0);

        // Confirms that the product was successfully added
        feedback.textContent = 'Added to your cart.';
      });
    })

    // Displays an error message if the product could not be loaded
    .catch(error => {
      root.textContent = error.message;
    });
})();
