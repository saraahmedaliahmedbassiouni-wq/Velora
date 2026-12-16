
const form = document.getElementById('registerForm');
const name = document.getElementById('name');
const email = document.getElementById('email');
const password = document.getElementById('password');
const confirmPassword = document.getElementById('confirmPassword');
const message = document.getElementById('message');
const verifyForm = document.getElementById('verifyForm');
const verifyEmail = document.getElementById('verifyEmail');
const verifyMessage = document.getElementById('verifyMessage');
const code = document.getElementById('code');
const resendBtn = document.getElementById('resendBtn');
let registrationId = '';

function showMessage(text, color) {
  message.textContent = text;
  message.style.color = color;
}

function showVerifyMessage(text, color) {
  verifyMessage.textContent = text;
  verifyMessage.style.color = color;
}

async function send(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || 'Something went wrong. Please try again.');
  }
  return result;
}

function setupPasswordToggle(input, button) {
  button.addEventListener('click', () => {
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    button.textContent = hidden ? 'HIDE' : 'SHOW';
  });
}

setupPasswordToggle(
  password,
  document.getElementById('showPasswordBtn')
);

setupPasswordToggle(
  confirmPassword,
  document.getElementById('showConfirmBtn')
);

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const userName = name.value.trim();
  const userEmail = email.value.trim().toLowerCase();
  const userPassword = password.value;

  if (!userName || !userEmail || !userPassword || !confirmPassword.value) {
    showMessage('Please fill in all fields.', '#e08a8a');
    return;
  }

  if (userPassword.length < 8) {
    showMessage('Password must be at least 8 characters.', '#e08a8a');
    return;
  }

  if (!/[A-Z]/.test(userPassword)) {
    showMessage('Password must include at least one uppercase letter.', '#e08a8a');
    return;
  }

  if (!/[0-9]/.test(userPassword)) {
    showMessage('Password must include at least one number.', '#e08a8a');
    return;
  }

  if (userPassword !== confirmPassword.value) {
    showMessage('Passwords do not match.', '#e08a8a');
    return;
  }

  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  showMessage('Sending your verification code...', '#b9b3ad');

  try {
    const result = await send('/api/auth/register', {
      name: userName,
      email: userEmail,
      password: userPassword
    });

    registrationId = result.registrationId;
    verifyEmail.textContent = userEmail;
    form.hidden = true;
    verifyForm.hidden = false;
    code.focus();
  } catch (error) {
    showMessage(error.message, '#e08a8a');
  } finally {
    submit.disabled = false;
  }
});

verifyForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const userCode = code.value.trim();

  if (!/^[0-9]{6}$/.test(userCode)) {
    showVerifyMessage('Please enter the 6-digit code.', '#e08a8a');
    return;
  }

  const submit = verifyForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  showVerifyMessage('Checking your code...', '#b9b3ad');

  try {
    await send('/api/auth/verify', { registrationId, code: userCode });
    showVerifyMessage('Account created successfully! Redirecting...', '#8fc79a');

    setTimeout(() => {
      window.location.href = 'login.html';
    }, 1200);
  } catch (error) {
    showVerifyMessage(error.message, '#e08a8a');
    submit.disabled = false;
  }
});

resendBtn.addEventListener('click', async (event) => {
  event.preventDefault();
  showVerifyMessage('Sending a new code...', '#b9b3ad');

  try {
    const result = await send('/api/auth/resend', { registrationId });
    code.value = '';
    showVerifyMessage(result.message, '#8fc79a');
  } catch (error) {
    showVerifyMessage(error.message, '#e08a8a');
  }
});
