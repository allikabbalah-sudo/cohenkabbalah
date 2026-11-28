(() => {
  "use strict";

  const CONFIG = {
    endpoint: "https://formspree.io/f/xppdeper",
    timeoutMs: 15000
  };

  // Analytics hook. Never pass personal details into events.
  function track(event, data = {}) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event, ...data });
    document.dispatchEvent(new CustomEvent("pkg:track", { detail: { event, ...data } }));
  }

  // Keep anchor targets clear of the sticky header at every width.
  const header = document.querySelector("header");
  new ResizeObserver(() => document.documentElement.style.setProperty("--offset", header.offsetHeight + "px")).observe(header);

  // The public email address is set once, in assets/contact.js.
  const address = (window.SITE_EMAIL || "").trim();
  if (address) {
    document.querySelectorAll("[data-email]").forEach(slot => {
      const link = document.createElement("a");
      link.href = "mailto:" + address;
      link.textContent = address;
      slot.replaceChildren(link);
    });
  }

  const menu = document.querySelector(".menu");
  const links = document.getElementById("links");
  function setMenu(open) {
    links.classList.toggle("open", open);
    menu.setAttribute("aria-expanded", String(open));
  }
  menu.addEventListener("click", () => setMenu(!links.classList.contains("open")));
  links.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && links.classList.contains("open")) { setMenu(false); menu.focus(); }
  });
  document.documentElement.classList.add("js");

  document.querySelectorAll("[data-cta]").forEach(link =>
    link.addEventListener("click", () => track("cta_click", { location: link.dataset.cta })));
  document.addEventListener("click", e => {
    if (e.target.closest('a[href*="wa.me"], a[href*="api.whatsapp.com"]')) track("whatsapp_click");
  });

  const form = document.getElementById("lead-form");
  if (!form) return;
  form.noValidate = true; // without JavaScript the browser's own validation applies
  const button = document.getElementById("submit");
  const formError = document.getElementById("form-error");
  const success = document.getElementById("success");

  const rules = {
    name: v => v.length >= 2 ? "" : "Please enter your full name.",
    whatsapp: v => !v ? (form.elements.email.value.trim() ? "" : "Please enter a WhatsApp number or an email address.") : /^\+?[\d\s().\-]+$/.test(v) && /^\d{7,15}$/.test(v.replace(/\D/g, ""))
      ? "" : "Please enter a valid number, including the country code.",
    email: v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "Please enter a valid email address."
  };

  function validate(id) {
    const field = form.elements[id];
    const message = rules[id](field.value.trim());
    field.setAttribute("aria-invalid", String(Boolean(message)));
    document.getElementById(id + "-error").textContent = message;
    return !message;
  }

  Object.keys(rules).forEach(id => {
    const field = form.elements[id];
    field.addEventListener("blur", () => { if (field.value) validate(id); });
    field.addEventListener("input", () => {
      if (field.getAttribute("aria-invalid") === "true") validate(id);
      if (id === "email" && form.elements.whatsapp.getAttribute("aria-invalid") === "true") validate("whatsapp");
    });
  });

  // A previous sending error no longer applies once the visitor edits the form.
  form.addEventListener("input", () => { formError.textContent = ""; });

  form.addEventListener("focusin", () => track("form_start"), { once: true });

  async function send(payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.timeoutMs);
    try {
      const response = await fetch(CONFIG.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const detail = body.error || (body.errors || []).map(x => x.message).join("; ");
        console.error("Form endpoint rejected the request:", response.status, detail);
        throw Object.assign(new Error(detail || "Request failed"), { status: response.status });
      }
    } finally {
      clearTimeout(timer);
    }
  }

  function showSuccess(payload) {
    const labels = { name: "Name", whatsapp: "WhatsApp", email: "Email", situation: "Your situation" };
    const list = document.getElementById("summary");
    Object.entries(labels).forEach(([key, label]) => {
      if (!payload[key]) return;
      const row = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = payload[key];
      row.append(dt, dd);
      list.append(row);
    });
    form.hidden = true;
    success.hidden = false;
    success.focus({ preventScroll: true });
    success.scrollIntoView({ block: "center" });
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (button.disabled) return;
    formError.textContent = "";
    const invalid = Object.keys(rules).filter(id => !validate(id));
    if (invalid.length) {
      form.elements[invalid[0]].focus();
      track("form_invalid", { fields: invalid.join(",") });
      return;
    }
    const payload = Object.fromEntries(new FormData(form));
    if (payload._gotcha) return; // spam trap
    // Omit empty fields: a blank email would fail Formspree validation.
    Object.keys(payload).forEach(k => {
      payload[k] = payload[k].trim();
      if (!payload[k]) delete payload[k];
    });

    button.disabled = true;
    button.textContent = "Sending...";
    try {
      track("form_submit");
      await send({ ...payload, _subject: "New free reading request" });
      track("generate_lead");
      showSuccess(payload);
    } catch (err) {
      console.error(err);
      formError.textContent = err.status
        ? "Your request could not be sent. Please try again later. (Error code " + err.status + ")"
        : "Your request could not be sent. Please check your connection and try again.";
      track("form_error");
    } finally {
      button.disabled = false;
      button.textContent = "Request Your Free Reading";
    }
  });
})();
