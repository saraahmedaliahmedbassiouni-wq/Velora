
/* Loads product information from the backend and displays it in the VÉLORA shop. */
(() => {

  // Name used to find the saved shopping cart in the browser
  const CART_KEY = 'veloraCart';

  // Gets the saved cart or returns an empty cart if none exists
  const readCart = () => {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY)) || [];
    } catch {
      return [];
    }
  };

  // Saves the updated cart and refreshes the cart number in the header
  const saveCart = cart => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartCount();
  };

  // Displays product prices with two decimal places when needed
  const money = value => '$' + Number(value).toFixed(2).replace(/\.00$/, '');

  // Prevents special characters in product information from being treated as HTML
  const esc = value =>
    String(value ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));

  // Counts all items in the cart and updates the number shown in the header
  function updateCartCount() {
    const count = readCart().reduce(
      (sum, item) => sum + (Number(item.quantity) || 0), 0
    );

    document.querySelectorAll('[data-cart-count]').forEach(el => {
      el.textContent = count;
      el.hidden = false;
    });
  }

  // Shows a small message when an action happens in the shop
  function toast(message, withCartLink) {
    let box = document.querySelector('.velora-toast');

    if (!box) {
      box = document.createElement('div');
      box.className = 'velora-toast';
      box.setAttribute('role', 'status');
      document.body.append(box);
    }

    box.textContent = message;

    // Adds a link to the cart when the message confirms an item was added
    if (withCartLink) {
      const link = document.createElement('a');
      link.href = 'cart.html';
      link.className = 'view-cart-link';
      link.textContent = 'VIEW CART →';
      box.append(link);
    }

    box.classList.toggle('has-link', !!withCartLink);
    box.classList.add('show');

    // Hides the message automatically after a few seconds
    clearTimeout(toast.timer);
    toast.timer = setTimeout(
      () => box.classList.remove('show'),
      withCartLink ? 4500 : 2600
    );
  }

  // Adds a shopping cart link to the header if it does not already exist
  const header = document.querySelector('.site-header');

  if (header && !header.querySelector('.cart-shortcut')) {
    const link = document.createElement('a');
    link.href = 'cart.html';
    link.className = 'cart-shortcut';
    link.innerHTML = 'CART <span data-cart-count>0</span>';
    link.setAttribute('aria-label', 'Open cart');
    header.append(link);
  }

  // Builds the HTML card for one product, including its picture, details, and size options
  function cardMarkup(p) {
    const sizeOptions = (p.sizes || [])
      .map(size => `<option value="${esc(size)}">${esc(size)}</option>`)
      .join('');

    const num = (p.sku.match(/\d+/) || [''])[0];

    return `<article class="product-card" id="${esc(p.sku)}" data-category="${esc(p.category)}">
      <a class="product-image" href="product.html?id=${encodeURIComponent(p._id)}" aria-label="View ${esc(p.name)} details">
        <img src="${esc(p.image)}" alt="${esc(p.name)} in ${esc(p.colour)}" loading="lazy" onerror="this.parentElement.classList.add('image-missing');this.style.display='none';">
        <span class="image-placeholder"><span>VÉLORA</span><small>PRODUCT IMAGE ${esc(num)}</small></span>
        <span class="product-number">${esc(num)}</span>
      </a>
      <div class="product-info">
        <div>
          <p class="product-category">${esc(p.category)} · ${esc(p.group)}</p>
          <h3>${esc(p.name)}</h3>
          <p class="product-colour">Colour: ${esc(p.colour)}</p>
        </div>
        <p class="price">${money(p.price)}</p>
      </div>
      <details class="size-selection">
        <summary>ADD TO CART</summary>
        <div class="size-selection-content">
          <label for="size-${esc(p.sku)}">SELECT SIZE</label>
          <select id="size-${esc(p.sku)}">
            <option value="">Choose a size</option>
            ${sizeOptions}
          </select>
          ${p.sizeChart && p.sizeChart.headers && p.sizeChart.headers.length ? `
            <details class="size-chart">
              <summary>${esc(p.sizeChart.title || 'VIEW SIZE CHART')}</summary>
              <table>
                <thead><tr>${p.sizeChart.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
                <tbody>${p.sizeChart.rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>
            </details>` : ''}
          ${p.sizeChart?.note ? `<p class="size-note">${esc(p.sizeChart.note)}</p>` : ''}
          <button type="button" class="add-product-button">ADD SELECTED SIZE TO CART</button>
          <p class="size-feedback" aria-live="polite"></p>
        </div>
      </details>
    </article>`;
  }

  // Holds all products received from the backend
  let products = [];

  // Displays products inside the correct category sections
  function render(list) {
    document.querySelectorAll('[data-product-grid]').forEach(grid => {
      const category = grid.dataset.productGrid;

      const filtered = list.filter(
        p => p.category.toLowerCase() === category.toLowerCase()
      );

      grid.innerHTML = filtered.length
        ? filtered.map(cardMarkup).join('')
        : '<p class="api-empty">No products are currently available in this category.</p>';
    });

    // Updates the number of products currently being displayed
    document.querySelectorAll('.shop-tools .results-count').forEach(el => {
      el.textContent = `${list.length} pieces`;
    });
  }

  // Creates the search box and sorting menu above the products
  function bindTools() {
    const intro = document.querySelector('.shop-intro');
    if (!intro) return;

    const tools = document.createElement('div');
    tools.className = 'shop-tools';

    tools.innerHTML = `
      <label class="visually-hidden" for="product-search">Search products</label>
      <input id="product-search" type="search" placeholder="Search the collection…">
      <label class="visually-hidden" for="product-sort">Sort products</label>
      <select id="product-sort">
        <option value="featured">Featured</option>
        <option value="name-asc">Name: A–Z</option>
        <option value="price-asc">Price: low to high</option>
        <option value="price-desc">Price: high to low</option>
      </select>
      <p class="results-count" aria-live="polite"></p>`;

    intro.append(tools);

    // Filters products by the search text and arranges them in the selected order
    const update = () => {
      const term = tools.querySelector('#product-search').value.trim().toLowerCase();
      const sort = tools.querySelector('#product-sort').value;

      let list = products.filter(p =>
        `${p.name} ${p.category} ${p.colour} ${p.group}`.toLowerCase().includes(term)
      );

      if (sort === 'name-asc') list.sort((a, b) => a.name.localeCompare(b.name));
      if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
      if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
      if (sort === 'featured') list.sort((a, b) => a.sku.localeCompare(b.sku));

      render(list);
    };

    // Updates the product list whenever visitors search or change the sorting option
    tools.querySelector('#product-search').addEventListener('input', update);
    tools.querySelector('#product-sort').addEventListener('change', update);
    tools.updateProducts = update;
  }

  // Detects when someone clicks an Add to Cart button
  document.addEventListener('click', event => {
    const button = event.target.closest('.add-product-button');
    if (!button) return;

    const card = button.closest('.product-card');
    const select = card.querySelector('select');
    const message = card.querySelector('.size-feedback');
    const size = select.value;

    // Stops the item from being added until a size is selected
    if (!size) {
      message.textContent = 'Please choose a size first.';
      select.focus();
      return;
    }

    // Finds the full product information using its SKU
    const p = products.find(item => item.sku === card.id);
    if (!p) return;

    const cart = readCart();
    const existing = cart.find(
      item => item.productId === p.sku && item.size === size
    );

    // Increases the quantity if the same product and size are already in the cart
    if (existing) {
      existing.quantity += 1;
    } else {
      cart.push({
        productId: p.sku,
        name: p.name,
        price: p.price,
        size,
        colour: p.colour,
        quantity: 1
      });
    }

    // Saves the cart and shows confirmation that the product was added
    saveCart(cart);
    message.textContent = 'Added to your cart. ';

    const link = document.createElement('a');
    link.href = 'cart.html';
    link.className = 'view-cart-link';
    link.textContent = 'VIEW CART →';
    message.append(link);

    toast(`${p.name} (${size}) added to your cart.`, true);

    // Temporarily changes the button text to show that the item was added
    button.textContent = 'ADDED ✓';
    setTimeout(
      () => button.textContent = 'ADD SELECTED SIZE TO CART',
      1500
    );
  });

  // Changes the highlighted category when visitors click a category link
  document.querySelectorAll('.category-nav a').forEach(link => {
    link.addEventListener('click', () => {
      document.querySelectorAll('.category-nav a').forEach(item => {
        item.classList.remove('active');
      });
      link.classList.add('active');
    });
  });

  // Adds the search and sorting tools and displays the current cart quantity
  bindTools();
  updateCartCount();

  // Takes visitors back to the category they selected before opening the shop
  function restoreCategoryPosition() {
    const rawHash = window.veloraInitialHash || window.location.hash;
    window.veloraInitialHash = '';

    if (!rawHash || rawHash === '#all') {
      document.documentElement.classList.add('velora-ready');
      return;
    }

    let id;

    // Converts the category link into a usable section ID
    try {
      id = decodeURIComponent(rawHash.slice(1));
    } catch {
      id = rawHash.slice(1);
    }

    const target = document.getElementById(id);

    if (!target) {
      document.documentElement.classList.add('velora-ready');
      return;
    }

    // Waits for the page to finish displaying before scrolling to the category
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        target.scrollIntoView({
          behavior: 'auto',
          block: 'start'
        });

        document.documentElement.classList.add('velora-ready');
      });
    });
  }

  // Requests the product list from the backend API
  fetch('/api/products')
    .then(response => {
      if (!response.ok) throw new Error('The product API could not be reached.');
      return response.json();
    })
    .then(result => {
      products = result.data || [];

      // Checks that the database contains the expected product catalogue
      if (products.length < 10) {
        throw new Error('The product catalogue has not been seeded yet.');
      }

      // Displays the products and returns visitors to their selected category
      document.querySelector('.shop-tools')?.updateProducts();
      restoreCategoryPosition();
    })

    // Shows an error on the shop page if the backend or product catalogue is unavailable
    .catch(error => {
      console.error(error);

      document.querySelectorAll('[data-product-grid]').forEach(grid => {
        grid.innerHTML = '<p class="api-error">The collection could not load. Start the backend and run <code>npm run seed</code>.</p>';
      });

      document.documentElement.classList.add('velora-ready');
    });

})();
