// Shared by the landing page and the playground: the menu on small screens,
// the footer's wire, and dropdowns (<details>) that open and close smoothly in
// every browser. Under reduced motion, or without the Web Animations API, they
// simply change. Reads nothing from the page but sizes, and sends nothing.
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const ease = "cubic-bezier(.2,.75,.2,1)";

  for (const details of document.querySelectorAll("details")) {
    const summary = details.querySelector(":scope > summary");
    if (!summary || typeof details.animate !== "function") continue;

    // Everything after the summary goes into one wrapper, so it can fade.
    const body = document.createElement("div");
    body.className = "details-body";
    while (summary.nextSibling) body.append(summary.nextSibling);
    details.append(body);

    let running = null;
    const finish = () => {
      details.classList.remove("closing", "animating");
      running = null;
    };

    summary.addEventListener("click", (event) => {
      if (reduce.matches) return;
      event.preventDefault();
      const from = details.getBoundingClientRect().height;
      running?.cancel();
      body.getAnimations().forEach((a) => a.cancel());

      const opening = !details.open || details.classList.contains("closing");
      details.classList.remove("closing");
      details.open = true;
      const openHeight = details.getBoundingClientRect().height;
      details.open = false;
      const closedHeight = details.getBoundingClientRect().height;
      details.open = true;

      const to = opening ? openHeight : closedHeight;
      const duration = Math.min(420, Math.max(220, Math.abs(to - from) * 1.4));
      details.classList.add("animating");
      if (!opening) details.classList.add("closing");

      running = details.animate({ height: [`${from}px`, `${to}px`] }, { duration, easing: ease });
      body.animate(
        opening
          ? [{ opacity: 0, transform: "translateY(-6px)" }, { opacity: 1, transform: "none" }]
          : [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-6px)" }],
        { duration: opening ? duration : duration * 0.7, easing: ease, fill: opening ? "none" : "forwards" },
      );
      running.onfinish = () => {
        if (!opening) {
          details.open = false;
          body.getAnimations().forEach((a) => a.cancel());
        }
        finish();
      };
      running.oncancel = () => details.classList.remove("animating");
    });
  }

  // A link can point at a closed dropdown: open it, so its words can be read.
  const aim = () => {
    const target = document.querySelector("details:target");
    if (target) {
      target.open = true;
      target.scrollIntoView({ block: "center" });
    }
  };
  addEventListener("hashchange", aim);
  aim();

  const menu = document.getElementById("menu");
  const nav = document.getElementById("site-nav");
  if (menu && nav) {
    const show = (open) => {
      nav.classList.toggle("open", open);
      menu.setAttribute("aria-expanded", String(open));
      menu.textContent = open ? "Close" : "Menu";
      if (open && !reduce.matches) nav.animate([{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out" });
    };
    menu.addEventListener("click", () => show(menu.getAttribute("aria-expanded") !== "true"));
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a")) show(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || menu.getAttribute("aria-expanded") !== "true") return;
      show(false);
      menu.focus();
    });
  }

  // The line above the footer is the wire. Its notch slides to the link you point at, and dips.
  const notch = document.querySelector(".notch");
  const foot = document.getElementById("footer");
  if (notch && foot && !reduce.matches && typeof notch.animate === "function") {
    let at = 0;
    const slide = (to) => {
      if (Math.abs(to - at) < 1) return;
      const now = new DOMMatrix(getComputedStyle(notch).transform).m41;
      at = to;
      notch.animate(
        [
          { transform: `translateX(${now}px)`, easing: "cubic-bezier(.3,.8,.3,1)" },
          { transform: `translateX(${to}px)`, offset: 0.55, easing: "ease-out" },
          { transform: `translateX(${to}px) scaleY(1.45)`, offset: 0.7 },
          { transform: `translateX(${to}px) scaleY(.85)`, offset: 0.86 },
          { transform: `translateX(${to}px)` },
        ],
        { duration: 620, fill: "forwards" },
      );
    };
    for (const link of foot.querySelectorAll(".links a")) {
      const go = () => {
        const line = notch.parentElement.getBoundingClientRect();
        const box = link.getBoundingClientRect();
        slide(Math.max(0, Math.min(line.width - 44, box.left + box.width / 2 - line.left - 22)));
      };
      link.addEventListener("pointerenter", go);
      link.addEventListener("focus", go);
    }
    foot.addEventListener("pointerleave", () => slide(0));
  }
})();
