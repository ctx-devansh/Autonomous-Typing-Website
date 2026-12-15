// Autonomous Typing Arm: page behaviour

document.addEventListener("DOMContentLoaded", () => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Equations: render $...$ and $$...$$ with KaTeX (loaded from the CDN).
  if (window.renderMathInElement) {
    renderMathInElement(document.body, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
    });
  }

  // Light / dark toggle. The saved choice is applied before paint by the
  // inline script in <head>; this keeps the button label in step.
  const toggle = document.querySelector(".mode-toggle");
  const label = document.querySelector(".mode-label");
  const syncLabel = () => {
    label.textContent = root.dataset.mode === "light" ? "Dark" : "Light";
  };
  syncLabel();
  toggle.addEventListener("click", () => {
    root.dataset.mode = root.dataset.mode === "light" ? "dark" : "light";
    try { localStorage.setItem("mode", root.dataset.mode); } catch (e) {}
    syncLabel();
  });

  // Highlight the nav link of the section on screen.
  const links = [...document.querySelectorAll(".nav a")];
  const sections = links
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);
  const navObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) =>
          a.classList.toggle("active", a.getAttribute("href") === `#${entry.target.id}`)
        );
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  sections.forEach((s) => navObserver.observe(s));

  // Count a number up from zero, keeping its decimal places.
  const countUp = (el) => {
    const text = el.textContent.trim();
    if (!/^\d+(\.\d+)?$/.test(text)) return;
    const target = parseFloat(text);
    const decimals = (text.split(".")[1] || "").length;
    const width = text.split(".")[0].length;  // keep leading zeros, e.g. "09"
    const start = performance.now();
    const duration = 1400;
    const frame = (now) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = (target * eased).toFixed(decimals);
      const [whole, frac] = value.split(".");
      el.textContent = whole.padStart(width, "0") + (frac ? `.${frac}` : "");
      if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };

  // Scroll reveal, and the stats count up when they come into view.
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("in");
        const stat = entry.target.querySelector(".stat-value:not(.todo)");
        if (stat && !reduceMotion) countUp(stat);
        revealObserver.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px" }
  );
  document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

  // "Play demo" button: plays the demo video once it has been added.
  document.querySelectorAll("[data-play]").forEach((button) => {
    button.addEventListener("click", () => {
      const video = document.getElementById(button.dataset.play);
      if (!video) return;
      video.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      video.play();
    });
  });

  // Template helper: while placeholders remain, show how many are left.
  // It disappears by itself once every .todo / .todo-cell / .placeholder is gone.
  const remaining = document.querySelectorAll(".todo, .todo-cell, .placeholder").length;
  if (remaining > 0) {
    const banner = document.createElement("div");
    banner.className = "todo-banner";
    banner.textContent = `${remaining} placeholder${remaining === 1 ? "" : "s"} left`;
    document.body.appendChild(banner);
  }
});
