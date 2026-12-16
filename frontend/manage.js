
(() => {
  // Finds an HTML element using its ID
  const $ = id => document.getElementById(id);

  // Gets the product form, product list, and status message
  const form = $('productForm');
  const list = $('manageProducts');
  const status = $('manageStatus');

  // Makes product information safe to display inside HTML
  const esc = value =>
    String(value ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  // Reads the signed-in token from the same storage used by login.js
  function getToken() {
    return localStorage.getItem('veloraToken') || sessionStorage.getItem('veloraToken');
  }

  // Sends requests to the backend and handles the response
  async function request(url, options = {}) {
    const response = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        ...(options.headers || {})
      },
      ...options
    });

    const result = await response.json();

    // Shows an error if the request was not successful
    if (!response.ok) {
      throw new Error(result.error || 'Request failed.');
    }

    return result;
  }

  // Clears the form and returns it to its default settings
  function clearForm() {
    form.reset();
    $('mongoId').value = '';
    $('stock').value = 10;
    $('saveProduct').textContent = 'ADD PRODUCT';
  }

  // Gets all products from the backend and displays them
  async function load() {
    list.textContent = 'Loading…';

    try {
      const result = await request('/api/products');

      // Creates a row for each product in the catalogue
      list.innerHTML = (result.data || [])
        .map(p => `
          <article class="manage-product-row">
            <img src="${esc(p.image)}" alt="">

            <div>
              <strong>${esc(p.name)}</strong>
              <small>
                ${esc(p.sku)} · ${esc(p.category)} · $${Number(p.price).toFixed(2)}
              </small>
            </div>

            <button type="button" data-edit="${p._id}">
              EDIT
            </button>

            <button
              type="button"
              class="delete"
              data-delete="${p._id}"
            >
              DELETE
            </button>
          </article>
        `)
        .join('') || 'No products found.';

    } catch (error) {
      // Displays an error if products cannot be loaded
      list.textContent = error.message;
    }
  }

  // Handles adding a new product or updating an existing one
  form.addEventListener('submit', async event => {
    event.preventDefault();

    status.textContent = 'Saving…';

    // Checks whether a product is being edited
    const id = $('mongoId').value;

    // Collects all product information from the form
    const payload = {
      sku: $('sku').value.trim(),
      name: $('name').value.trim(),
      price: Number($('price').value),
      category: $('category').value.trim(),
      group: $('group').value.trim(),
      colour: $('colour').value.trim(),
      sizes: $('sizes').value
        .split(',')
        .map(x => x.trim())
        .filter(Boolean),
      image: $('image').value.trim(),
      description: $('description').value.trim(),
      stock: Number($('stock').value)
    };

    try {
      // Sends the product information to the correct backend route
      await request(
        id ? `/api/products/${id}` : '/api/products',
        {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        }
      );

      // Shows whether the product was added or updated
      status.textContent = id
        ? 'Product updated successfully.'
        : 'Product added successfully.';

      // Clears the form and reloads the product list
      clearForm();
      await load();

    } catch (error) {
      // Displays an error if saving the product fails
      status.textContent = error.message;
    }
  });

  // Handles clicks on the Edit and Delete buttons
  list.addEventListener('click', async event => {
    const edit = event.target.closest('[data-edit]');
    const del = event.target.closest('[data-delete]');

    try {
      // Gets the selected product and fills its information into the form
      if (edit) {
        const result = await request(
          `/api/products/${edit.dataset.edit}`
        );

        const p = result.data;

        $('mongoId').value = p._id;
        $('sku').value = p.sku;
        $('name').value = p.name;
        $('price').value = p.price;
        $('category').value = p.category;
        $('group').value = p.group;
        $('colour').value = p.colour;
        $('sizes').value = p.sizes.join(', ');
        $('image').value = p.image;
        $('stock').value = p.stock;
        $('description').value = p.description;

        // Changes the button text to show that the product is being edited
        $('saveProduct').textContent = 'SAVE CHANGES';

        // Scrolls back to the form smoothly
        window.scrollTo({
          top: 0,
          behavior: 'smooth'
        });
      }

      // Deletes the selected product after confirmation
      if (del) {
        if (!confirm('Delete this product from the catalogue?')) {
          return;
        }

        await request(
          `/api/products/${del.dataset.delete}`,
          { method: 'DELETE' }
        );

        status.textContent = 'Product deleted.';

        // Reloads the list after deleting the product
        await load();
      }

    } catch (error) {
      // Displays an error if editing or deleting fails
      status.textContent = error.message;
    }
  });

  // Clears the form or reloads the product list when these buttons are clicked
  $('cancelEdit').addEventListener('click', clearForm);
  $('refreshProducts').addEventListener('click', load);

  // Verify the current account before displaying the management interface.
  (async () => {
    const token = getToken();
    if (!token) {
      window.location.replace('login.html');
      return;
    }
    try {
      const response = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (!response.ok || result.user?.role !== 'admin') {
        alert('Administrator access is required.');
        window.location.replace('shop.html');
        return;
      }
      load();
    } catch {
      window.location.replace('login.html');
    }
  })();
})();
