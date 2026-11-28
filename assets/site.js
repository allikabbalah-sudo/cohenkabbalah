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

  // Cookie choice. Accept All and Reject All carry equal weight.
  const consent = window.pkConsent || { choice: "", optIn: true, gpc: false };

  function clearCookies() {
    const parts = location.hostname.split(".");
    const domains = ["", ...parts.map((_, i) => "; domain=." + parts.slice(i).join("."))];
    document.cookie.split(";").map(x => x.split("=")[0].trim())
      .filter(name => /^(_ga|_gid|_gat|_gcl|_gac|_fbp|_fbc|_uet|_clck|_clsk)/.test(name))
      .forEach(name => domains.forEach(domain => { document.cookie = name + "=; Max-Age=0; path=/" + domain; }));
  }

  function choose(value) {
    try { localStorage.setItem("pk-consent", JSON.stringify({ v: value, t: Date.now() })); } catch (err) {}
    consent.choice = value;
    document.querySelector(".consent").remove();
    if (value === "yes") { if (window.pkLoad) window.pkLoad(); return; }
    clearCookies();
    if (window.pkLoaded) location.reload();
  }

  function consentBox() {
    if (document.querySelector(".consent")) return;
    const now = consent.choice === "yes" ? "Your current choice: accepted." : consent.choice === "no" ? "Your current choice: rejected."
      : consent.gpc ? "Your browser sends a Global Privacy Control signal, so these tools are off." : "";
    const box = document.createElement("div");
    box.className = "consent";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "Cookie choice");
    box.innerHTML = "<h2>Your Cookie Choice</h2><p>With your choice, Google Tag Manager loads measurement and advertising tools that may use cookies. " +
      (consent.optIn ? "They stay off unless you accept. " : "You can opt out by rejecting them. ") +
      'The site and the form work either way. <a href="/privacy/">Privacy Policy</a></p>' + (now ? "<p><strong>" + now + "</strong></p>" : "") +
      '<div><button type="button" class="btn" data-c="yes">Accept All</button><button type="button" class="btn" data-c="no">Reject All</button></div>';
    box.addEventListener("click", e => { if (e.target.dataset.c) choose(e.target.dataset.c); });
    document.body.prepend(box);
  }
  if (!consent.choice && !consent.gpc) consentBox();
  const settings = document.getElementById("cookie-settings");
  if (settings) settings.addEventListener("click", () => { consentBox(); document.querySelector(".consent button").focus(); });

  // Reaching the full form and finishing an article.
  function seen(el, event) {
    if (!el) return;
    const watcher = new IntersectionObserver(list => {
      if (list.some(x => x.isIntersecting)) { track(event, { page: location.pathname }); watcher.disconnect(); }
    }, { threshold: 0.2 });
    watcher.observe(el);
  }
  seen(document.getElementById("reading"), "form_view");
  seen(document.querySelector(".article-end"), "article_complete");

  document.querySelectorAll("form[data-lead]").forEach(setupForm);

  function setupForm(form) {
  const place = form.dataset.lead;
  form.noValidate = true; // without JavaScript the browser's own validation applies
  const button = form.querySelector('button[type="submit"]');
  const formError = form.querySelector(".status");
  const success = form.nextElementSibling;

  const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const isPhone = v => /^\+?[\d\s().\-]+$/.test(v) && /^\d{7,15}$/.test(v.replace(/\D/g, ""));
  const value = name => form.elements[name] ? form.elements[name].value.trim() : "";
  const all = {
    name: v => v.length >= 2 ? "" : "Please enter a first name or nickname.",
    contact: v => isEmail(v) || isPhone(v) ? "" : "Please enter a WhatsApp number with country code, or an email address.",
    whatsapp: v => !v ? (value("email") ? "" : "Please enter a WhatsApp number or an email address.") : isPhone(v)
      ? "" : "Please enter a valid number, including the country code.",
    email: v => !v || isEmail(v) ? "" : "Please enter a valid email address."
  };
  const rules = Object.fromEntries(Object.entries(all).filter(([name]) => form.elements[name]));
  const errorFor = field => document.getElementById(field.id + "-error");

  function validate(name) {
    const field = form.elements[name];
    const message = rules[name](field.value.trim());
    field.setAttribute("aria-invalid", String(Boolean(message)));
    errorFor(field).textContent = message;
    return !message;
  }

  Object.keys(rules).forEach(name => {
    const field = form.elements[name];
    field.addEventListener("blur", () => { if (field.value) validate(name); });
    field.addEventListener("input", () => {
      if (field.getAttribute("aria-invalid") === "true") validate(name);
      if (name === "email" && form.elements.whatsapp.getAttribute("aria-invalid") === "true") validate("whatsapp");
    });
  });

  // A previous sending error no longer applies once the visitor edits the form.
  form.addEventListener("input", () => { formError.textContent = ""; });

  form.addEventListener("focusin", () => track("form_start", { form: place }), { once: true });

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
    const labels = { name: "Name", whatsapp: "WhatsApp", email: "Email", topic: "Subject", situation: "Your message" };
    const list = success.querySelector("dl");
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
    const invalid = Object.keys(rules).filter(name => !validate(name));
    if (invalid.length) {
      form.elements[invalid[0]].focus();
      track("form_invalid", { form: place, fields: invalid.join(",") });
      return;
    }
    const payload = Object.fromEntries(new FormData(form));
    if (payload._gotcha) return; // spam trap
    // Omit empty fields: a blank email would fail Formspree validation.
    Object.keys(payload).forEach(k => {
      payload[k] = payload[k].trim();
      if (!payload[k]) delete payload[k];
    });

    if (payload.contact) {
      payload[isEmail(payload.contact) ? "email" : "whatsapp"] = payload.contact;
      delete payload.contact;
    }

    button.disabled = true;
    button.textContent = "Sending...";
    try {
      track("form_submit", { form: place });
      await send({ ...payload, _subject: "New free reading request" });
      track("generate_lead", { form: place });
      showSuccess(payload);
    } catch (err) {
      console.error(err);
      formError.textContent = err.status
        ? "Your request could not be sent. Please try again later. (Error code " + err.status + ")"
        : "Your request could not be sent. Please check your connection and try again.";
      track("form_error", { form: place });
    } finally {
      button.disabled = false;
      button.textContent = "Send Privately";
    }
  });
  }
})();
