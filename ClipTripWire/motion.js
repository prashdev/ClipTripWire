// Shared motion for the landing page and the playground: dropdowns (<details>)
// open and close smoothly in every browser, not only those that can animate
// ::details-content. Does nothing when the reader prefers reduced motion,
// or when the browser has no Web Animations API; the dropdowns then simply
// open and close. Reads nothing from the page but sizes, and sends nothing.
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
})();
