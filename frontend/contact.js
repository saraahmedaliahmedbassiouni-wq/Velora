
// VÉLORA contact form connected to the MongoDB-backed messages API.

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

  // Finds the contact form on the page
  const form = document.querySelector('.contact-form');

  // Stops the script if there is no contact form
  if (!form) return;

  // Gets the message box, submit button, and form note
  const message = form.querySelector('#message');
  const submit = form.querySelector('button[type="submit"]');
  const note = form.querySelector('.form-note');

  // Creates an area for showing success messages and errors
  const status = document.createElement('p');

  status.className = 'contact-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  // Places the status message below the form note or at the end of the form
  if (note) {
    note.insertAdjacentElement('afterend', status);
  } else {
    form.append(status);
  }

  // Adds a character counter below the message box
  if (message) {
    const counter = document.createElement('small');

    counter.className = 'message-counter';

    message.insertAdjacentElement('afterend', counter);

    // Updates the counter whenever the customer types
    const updateCounter = () => {
      counter.textContent = `${message.value.length} characters`;
    };

    message.addEventListener('input', updateCounter);
    updateCounter();
  }

  // Handles what happens when the customer submits the contact form
  form.addEventListener('submit', async event => {
    event.preventDefault();

    // Clears previous messages before checking the form
    status.textContent = '';
    status.classList.remove('success', 'error');

    // Checks that all required fields are filled correctly
    if (!form.reportValidity()) return;

    // Gets the customer's email address
    const email = form.querySelector('#email');

    // Checks that the email address has a valid format
    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())
    ) {
      email.setCustomValidity('Please enter a valid email address.');
      email.reportValidity();
      email.setCustomValidity('');
      return;
    }

    // Saves the original button text before changing it
    const original = submit?.innerHTML;

    // Disables the button and shows that the message is being sent
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'SENDING…';
    }

    try {
      // Sends the customer's message to the backend API
      const response = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: form.querySelector('#full-name').value.trim(),
          email: email.value.trim(),
          subject: form.querySelector('#subject').value,
          message: message.value.trim()
        })
      });

      // Reads the response returned by the backend
      const result = await response.json();

      // Shows an error if the message could not be saved
      if (!response.ok) {
        throw new Error(result.error || 'Your message could not be sent.');
      }

      // Shows a success message after the message is saved
      status.textContent =
        result.message || 'Thank you! Your message has been saved.';

      status.classList.add('success');

      // Clears the form after successful submission
      form.reset();

      // Resets the character counter after clearing the message
      const counter = form.querySelector('.message-counter');

      if (counter) {
        counter.textContent = '0 characters';
      }

    } catch (error) {
      // Shows an error if sending or saving the message fails
      status.textContent = error.message + ' Please try again.';
      status.classList.add('error');

    } finally {
      // Restores the submit button after the request finishes
      if (submit) {
        submit.innerHTML = original;
        submit.disabled = false;
      }
    }
  });
})();
