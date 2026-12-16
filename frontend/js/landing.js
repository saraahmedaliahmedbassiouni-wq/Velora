(function () {
  "use strict";

  const root = document.documentElement;
  const themeToggle = document.getElementById("themeToggle");
  const themeToggleText = document.getElementById("themeToggleText");

  function setTheme(theme, saveChoice) {
    const nextTheme = theme === "light" ? "light" : "dark";
    root.setAttribute("data-theme", nextTheme);

    const switchTo = nextTheme === "light" ? "dark" : "light";
    const label = "Switch to " + switchTo + " theme";
    if (themeToggle) {
      themeToggle.setAttribute("aria-label", label);
      themeToggle.setAttribute("title", label);
      themeToggle.setAttribute("aria-pressed", String(nextTheme === "light"));
    }
    if (themeToggleText) themeToggleText.textContent = label;

    if (saveChoice) {
      try {
        localStorage.setItem("velora-theme", nextTheme);
      } catch (error) {}
    }
  }

  setTheme(root.getAttribute("data-theme"), false);
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      const currentTheme = root.getAttribute("data-theme");
      setTheme(currentTheme === "light" ? "dark" : "light", true);
    });
  }

  const artboard = document.querySelector(".landing-frame");
  function fitArtboard() {
    if (!artboard) return;
    const oldMaxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const scrollRatio = oldMaxScroll ? window.scrollY / oldMaxScroll : 0;

    if (window.innerWidth < 1280) {
      artboard.style.zoom = String(window.innerWidth / 1280);
      artboard.style.marginLeft = "0";
      artboard.style.marginRight = "0";
    } else {
      artboard.style.zoom = "1";
      artboard.style.marginLeft = "auto";
      artboard.style.marginRight = "auto";
    }

    window.requestAnimationFrame(function () {
      const newMaxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo(0, newMaxScroll * scrollRatio);
    });
  }
  fitArtboard();
  window.addEventListener("resize", fitArtboard);

  const faqButtons = Array.from(document.querySelectorAll(".faq-question"));
  faqButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      const item = button.closest(".faq-item");
      const answer = item.querySelector(".faq-answer");
      const shouldOpen = button.getAttribute("aria-expanded") !== "true";

      faqButtons.forEach(function (otherButton) {
        otherButton.setAttribute("aria-expanded", "false");
        otherButton.closest(".faq-item").querySelector(".faq-answer").hidden = true;
      });

      button.setAttribute("aria-expanded", String(shouldOpen));
      answer.hidden = !shouldOpen;
    });
  });

  let testimonialSets = [];

  const grid = document.getElementById("testimonialGrid");
  const dots = Array.from(document.querySelectorAll(".testimonial-dots .dot"));
  let index = 2;

  function renderTestimonials() {
    if (!grid || !testimonialSets[index]) return;
    grid.innerHTML = "";
    testimonialSets[index].forEach(function (review) {
      const card = document.createElement("article");
      card.className = "testimonial-card";

      const avatar = document.createElement("img");
      avatar.className = "avatar";
      avatar.src = review.image;
      avatar.alt = "Customer portrait";

      const copy = document.createElement("div");
      copy.className = "testimonial-copy";
      const name = document.createElement("h3");
      name.textContent = review.name;
      const meta = document.createElement("p");
      meta.className = "review-meta";
      meta.textContent = "VÉLORA customer";
      const stars = document.createElement("div");
      stars.className = "stars";
      stars.textContent = "★".repeat(review.rating);
      stars.style.setProperty("--rating", review.rating);
      stars.setAttribute("aria-label", review.rating + " out of 5 stars");
      const when = document.createElement("span");
      when.textContent = "Recent review";
      stars.appendChild(when);
      const quote = document.createElement("p");
      quote.className = "review-quote";
      quote.textContent = "“" + review.quote + "”";
      copy.append(name, meta, stars, quote);

      const mark = document.createElement("span");
      mark.className = "review-mark";
      mark.setAttribute("aria-hidden", "true");

      const logo = document.createElement("img");
      logo.src = "assets/google-logo.png";
      logo.alt = "";

      mark.appendChild(logo);

     card.append(avatar, copy, mark);
     grid.appendChild(card);
    });
    dots.forEach(function (dot, dotIndex) {
      dot.classList.toggle("active", dotIndex === index);
      dot.setAttribute("aria-pressed", String(dotIndex === index));
    });
  }

  function changePage(direction) {
    if (!testimonialSets.length) return;
    index = (index + direction + testimonialSets.length) % testimonialSets.length;
    renderTestimonials();
  }

  const previous = document.getElementById("testimonialPrev");
  const next = document.getElementById("testimonialNext");
  if (previous) previous.addEventListener("click", function () { changePage(-1); });
  if (next) next.addEventListener("click", function () { changePage(1); });
  dots.forEach(function (dot, dotIndex) {
    dot.addEventListener("click", function () {
      index = dotIndex;
      renderTestimonials();
    });
  });

  function loadData(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error("API request failed");
      return response.json();
    });
  }

  loadData("/api/reviews")
    .then(function (result) {
      for (let i = 0; i < result.data.length; i += 2) {
        testimonialSets.push(result.data.slice(i, i + 2));
      }
      index = Math.min(index, testimonialSets.length - 1);
      renderTestimonials();
    })
    .catch(console.error);

  const gallery = document.getElementById("collections");

  loadData("/api/categories")
    .then(function (result) {
      result.data.forEach(function (category) {
        const card = document.createElement("a");
        card.className = "category-card";
        card.href = category.link;

        const image = document.createElement("img");
        image.src = category.image;
        image.alt = category.alt;

        const overlay = document.createElement("span");
        overlay.className = "category-overlay";

        const name = document.createElement("span");
        name.className = "category-name";
        name.textContent = category.name;

        card.append(image, overlay, name);
        gallery.appendChild(card);
      });
    })
    .catch(console.error);
})();
