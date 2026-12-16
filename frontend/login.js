const form = document.getElementById("loginForm");
const email = document.getElementById("email");
const password = document.getElementById("password");
const showBtn = document.getElementById("showBtn");
const message = document.getElementById("message");
const remember = document.getElementById("remember");

document.getElementById("forgotLink").addEventListener("click", (event) => {
  event.preventDefault();
  showMessage("Password reset is not available yet.", "#b9b3ad");
});

document.querySelectorAll(".social button").forEach((button) => {
  button.addEventListener("click", () => {
    showMessage("Social sign-in is not available yet.", "#b9b3ad");
  });
});

showBtn.addEventListener("click", () => {
  const hidden = password.type === "password";
  password.type = hidden ? "text" : "password";
  showBtn.textContent = hidden ? "HIDE" : "SHOW";
});

function showMessage(text, color) {
  message.textContent = text;
  message.style.color = color;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const userEmail = email.value.trim().toLowerCase();
  const userPassword = password.value;

  if (!userEmail || !userPassword) {
    showMessage("Please enter your email and password.", "#e08a8a");
    return;
  }

  if (!userEmail.includes("@")) {
    showMessage("Please enter a valid email address.", "#e08a8a");
    return;
  }

  showMessage("Signing you in...", "#b9b3ad");

  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: userEmail,
        password: userPassword,
        remember: remember.checked
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Login failed.");
    }

    localStorage.removeItem("veloraToken");
    localStorage.removeItem("veloraUser");
    sessionStorage.removeItem("veloraToken");
    sessionStorage.removeItem("veloraUser");

    const storage = remember.checked ? localStorage : sessionStorage;
    storage.setItem("veloraToken", result.token);
    storage.setItem("veloraUser", JSON.stringify(result.user));

    showMessage("Login successful! Redirecting...", "#8fc79a");

    setTimeout(() => {
      window.location.href = "landing.html";
    }, 1000);

  } catch (error) {
    showMessage(
      error.message || "Something went wrong. Please try again.",
      "#e08a8a"
    );
  }
});
