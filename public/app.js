/* CampusPass — single-page interactions and behaviour wall */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const CATEGORY_CLASS = {
    "Helping others": "helping",
    "Class participation": "participation",
    "Leadership": "leadership",
    "Kindness & respect": "kindness",
    "Teamwork": "teamwork",
  };

  const AVATAR_TONES = ["a", "b", "c", "d"];

  /* ---------------------------------------------------------------------
     Small helpers
     --------------------------------------------------------------------- */

  let toastTimer;

  function showToast(message) {
    const toast = $("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function timeAgo(isoDate) {
    const time = new Date(isoDate).getTime();
    if (!Number.isFinite(time)) return "Recently";
    const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
    if (seconds < 60) return "Just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
    const date = new Date(time);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: sameYear ? undefined : "numeric",
    });
  }

  function initialsFor(name) {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    return parts
      .slice(0, 2)
      .map((part) => Array.from(part)[0] || "")
      .join("")
      .toUpperCase();
  }

  function toneFor(name) {
    let sum = 0;
    for (const char of String(name)) sum += char.codePointAt(0) || 0;
    return AVATAR_TONES[sum % AVATAR_TONES.length];
  }

  /* ---------------------------------------------------------------------
     Mobile navigation, active link and sticky header
     --------------------------------------------------------------------- */

  const header = $(".site-header");
  const navToggle = $("#navToggle");
  const primaryNav = $("#primaryNav");

  function closeNav() {
    if (!navToggle || !primaryNav) return;
    navToggle.setAttribute("aria-expanded", "false");
    const label = $(".nav-toggle__label", navToggle);
    if (label) label.textContent = "Menu";
    primaryNav.classList.remove("is-open");
  }

  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", () => {
      const open = primaryNav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", String(open));
      const label = $(".nav-toggle__label", navToggle);
      if (label) label.textContent = open ? "Close" : "Menu";
    });

    $$("a", primaryNav).forEach((link) => link.addEventListener("click", closeNav));

    document.addEventListener("click", (event) => {
      if (!primaryNav.classList.contains("is-open")) return;
      if (primaryNav.contains(event.target) || navToggle.contains(event.target)) return;
      closeNav();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && primaryNav.classList.contains("is-open")) {
        closeNav();
        navToggle.focus();
      }
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 940) closeNav();
    });
  }

  if (header) {
    const updateHeader = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
  }

  if ("IntersectionObserver" in window) {
    const navLinks = $$("[data-nav]");
    const linkFor = (id) => navLinks.find((link) => link.dataset.nav === id);
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          navLinks.forEach((link) => link.classList.remove("is-active"));
          const active = linkFor(entry.target.id);
          if (active) active.classList.add("is-active");
        });
      },
      { rootMargin: "-38% 0px -55% 0px", threshold: 0 }
    );

    ["dashboard", "digital-id", "achievements", "feedback"].forEach((id) => {
      const section = document.getElementById(id);
      if (section) sectionObserver.observe(section);
    });
  }

  /* ---------------------------------------------------------------------
     Copy student ID
     --------------------------------------------------------------------- */

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.top = "-1000px";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    const copied = document.execCommand("copy");
    helper.remove();
    if (!copied) throw new Error("Copy failed");
  }

  const copyIdBtn = $("#copyIdBtn");
  if (copyIdBtn) {
    copyIdBtn.addEventListener("click", async () => {
      const value = copyIdBtn.dataset.copy || "STU2026001";
      try {
        await copyText(value);
        showToast(`Student ID ${value} copied`);
      } catch {
        showToast(`Your student ID is ${value}`);
      }
    });
  }

  /* ---------------------------------------------------------------------
     Behaviour wall
     --------------------------------------------------------------------- */

  const wall = $(".wall");
  const feedbackList = $("#feedbackList");
  const fbCount = $("#fbCount");
  const fbCountLabel = $("#fbCountLabel");
  const avgScore = $("#avgScore");
  const avgStarsFill = $("#avgStarsFill");
  const wallScore = $(".wall__score");
  let firstRender = true;

  function updateSummary(stats) {
    const count = Number(stats && stats.count) || 0;
    const average = Number(stats && stats.average) || 0;
    if (fbCount) fbCount.textContent = String(count);
    if (fbCountLabel) fbCountLabel.textContent = count === 1 ? "note" : "notes";
    if (avgScore) avgScore.textContent = count ? average.toFixed(1) : "—";
    if (avgStarsFill) {
      const ratio = count ? Math.max(0, Math.min(1, average / 5)) : 0;
      avgStarsFill.style.width = `${ratio * 100}%`;
    }
    if (wallScore) {
      wallScore.setAttribute(
        "aria-label",
        count
          ? `Average behaviour rating: ${average.toFixed(1)} out of 5 from ${count} ${count === 1 ? "note" : "notes"}`
          : "No behaviour ratings yet"
      );
    }
  }

  function buildNote(item, isNew) {
    const note = el("article", `note${isNew ? " note--new" : ""}`);
    note.dataset.id = String(item.id);

    const top = el("header", "note__top");
    const avatar = el("span", `avatar avatar--${toneFor(item.name)}`, initialsFor(item.name));
    avatar.setAttribute("aria-hidden", "true");

    const who = el("div", "note__who");
    who.append(el("h4", "", item.name), el("p", "", timeAgo(item.created_at)));
    top.append(avatar, who);

    const tags = el("div", "note__tags");
    const catKey = CATEGORY_CLASS[item.category] || "";
    tags.append(el("span", `note__cat${catKey ? ` note__cat--${catKey}` : ""}`, item.category));

    const rating = Math.max(1, Math.min(5, Number(item.rating) || 1));
    const stars = el("span", "note__stars");
    stars.setAttribute("role", "img");
    stars.setAttribute("aria-label", `${rating} out of 5 stars`);
    stars.append(
      el("span", "note__stars-on", "★".repeat(rating)),
      el("span", "note__stars-off", "★".repeat(5 - rating))
    );
    tags.append(stars);

    const about = item.subject ? el("p", "note__subject") : null;
    if (about) {
      about.append(
        el("span", "note__subject-label", "About"),
        el("strong", "", item.subject)
      );
    }

    note.append(top, tags, ...(about ? [about] : []), el("p", "note__text", item.message));
    return note;
  }

  function renderFeedback(items, stats, newId) {
    if (!feedbackList) return;
    const list = Array.isArray(items) ? items : [];
    updateSummary(stats || { count: list.length, average: 0 });
    feedbackList.replaceChildren();

    if (!list.length) {
      const empty = el("div", "wall-empty");
      empty.append(
        el("strong", "", "The wall is waiting for its first note."),
        el("p", "", "Recognise a classmate above and your note will appear here.")
      );
      feedbackList.append(empty);
      return;
    }

    list.forEach((item) => {
      feedbackList.append(buildNote(item, newId !== undefined && Number(item.id) === Number(newId)));
    });

    if (firstRender) {
      firstRender = false;
      feedbackList.scrollTop = 0;
    }
  }

  function renderWallError(message) {
    if (!feedbackList) return;
    const box = el("div", "wall-error");
    box.append(
      el("strong", "", "The wall is taking a short break."),
      el("p", "", message || "We could not load the notes right now. Please try again."),
      (() => {
        const button = el("button", "btn btn--cream btn--small", "Try again");
        button.type = "button";
        button.addEventListener("click", loadFeedback);
        return button;
      })()
    );
    feedbackList.replaceChildren(box);
  }

  function renderWallSkeletons() {
    if (!feedbackList) return;
    feedbackList.replaceChildren();
    for (let i = 0; i < 2; i += 1) {
      const card = el("div", "note note--skeleton");
      card.setAttribute("aria-hidden", "true");
      card.append(
        el("div", "skeleton skeleton--row"),
        el("div", "skeleton skeleton--line"),
        el("div", "skeleton skeleton--line skeleton--short")
      );
      feedbackList.append(card);
    }
  }

  async function loadFeedback() {
    if (!feedbackList) return;
    renderWallSkeletons();
    try {
      const backend = window.CampusPassBackend;
      if (!backend || typeof backend.loadWall !== "function") throw new Error("Backend missing");
      const data = await backend.loadWall();
      renderFeedback(data.items, data.stats);
    } catch (error) {
      const message =
        error instanceof TypeError
          ? "We could not load the notes right now. Check your connection and try again."
          : (error && error.message) ||
            "We could not load the notes right now. Check your connection and try again.";
      renderWallError(message);
    }
  }

  /* ---------------------------------------------------------------------
     Feedback form
     --------------------------------------------------------------------- */

  const form = $("#feedbackForm");
  const submitBtn = $("#submitBtn");
  const submitLabel = submitBtn ? $(".btn__label", submitBtn) : null;
  const statusEl = $("#formStatus");
  const messageInput = $("#fbMessage");
  const counterEl = $("#fbCounter");
  const ratingHint = $("#ratingHint");

  const FIELDS = {
    name: { control: $("#fbName"), error: $("#fbNameError") },
    phone: { control: $("#fbPhone"), error: $("#fbPhoneError") },
    subject: { control: $("#fbSubject"), error: $("#fbSubjectError") },
    category: { control: $("#fbCategory"), error: $("#fbCategoryError") },
    rating: { control: null, error: $("#fbRatingError") },
    message: { control: messageInput, error: $("#fbMessageError") },
  };

  function setFieldError(field, message) {
    const entry = FIELDS[field];
    if (!entry) return;
    if (entry.error) entry.error.textContent = message || "";
    if (entry.control) {
      if (message) entry.control.setAttribute("aria-invalid", "true");
      else entry.control.removeAttribute("aria-invalid");
    }
  }

  function clearFieldError(field) {
    if (!FIELDS[field]) return;
    setFieldError(field, "");
  }

  function clearAllErrors() {
    Object.keys(FIELDS).forEach(clearFieldError);
  }

  function selectedRating() {
    const checked = form ? form.querySelector('input[name="rating"]:checked') : null;
    return checked ? Number(checked.value) : 0;
  }

  function updateRatingHint() {
    if (!ratingHint) return;
    const value = selectedRating();
    ratingHint.textContent = value ? `${value} of 5 stars selected` : "Choose a rating from 1 to 5 stars";
  }

  function updateCounter() {
    if (!messageInput || !counterEl) return;
    counterEl.textContent = `${messageInput.value.length} / 400`;
  }

  function setStatus(message, type) {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.classList.remove("is-success", "is-error");
    if (message && type) statusEl.classList.add(`is-${type}`);
  }

  function validateForm() {
    clearAllErrors();
    const nameControl = FIELDS.name.control;
    const phoneControl = FIELDS.phone.control;
    const categoryControl = FIELDS.category.control;
    const subjectControl = FIELDS.subject.control;
    const errors = {};

    const name = nameControl ? nameControl.value.trim().replace(/\s+/g, " ") : "";
    if (name.length < 2) errors.name = "Please enter your name (at least 2 characters).";
    else if (name.length > 50) errors.name = "Please keep your name to 50 characters or fewer.";
    else if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(name)) {
      errors.name = "Use letters, spaces, full stops, apostrophes or hyphens only.";
    }

    const phoneRaw = phoneControl ? phoneControl.value.trim() : "";
    const digits = phoneRaw.replace(/\D/g, "");
    if (!phoneRaw) errors.phone = "Please add your phone number.";
    else if (!/^[0-9+()\s-]+$/.test(phoneRaw) || digits.length < 7 || digits.length > 15) {
      errors.phone = "Enter a valid phone number with 7 to 15 digits.";
    } else if (!/^\+?\d+$/.test(phoneRaw.replace(/[()\s-]/g, ""))) {
      errors.phone = "Use the format +91 98765 43210.";
    }

    const subject = subjectControl ? subjectControl.value.trim().replace(/\s+/g, " ") : "";
    if (subject.length < 2) errors.subject = "Please enter the student's name or roll number.";
    else if (subject.length > 60) errors.subject = "Please keep the name or roll number to 60 characters or fewer.";
    else if (!/^[\p{L}\p{N}][\p{L}\p{N} .()/-]*$/u.test(subject)) {
      errors.subject = "Use letters, numbers, spaces, full stops, brackets, slashes or hyphens only.";
    }

    const category = categoryControl ? categoryControl.value : "";
    if (!CATEGORY_CLASS[category]) errors.category = "Please choose a behaviour.";

    const rating = selectedRating();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.rating = "Please choose a rating from 1 to 5 stars.";
    }

    const message = messageInput ? messageInput.value.trim() : "";
    if (message.length < 10) errors.message = "Please write at least 10 characters.";
    else if (message.length > 400) errors.message = "Please keep your note to 400 characters or fewer.";

    Object.entries(errors).forEach(([field, text]) => setFieldError(field, text));

    if (Object.keys(errors).length) return null;

    return {
      name,
      phone: phoneRaw.replace(/[()\s-]/g, ""),
      subject,
      category,
      rating,
      message,
      website: $("#fbWebsite") ? $("#fbWebsite").value : "",
    };
  }

  Object.entries(FIELDS).forEach(([field, entry]) => {
    if (!entry.control) return;
    const eventName = entry.control.tagName === "SELECT" ? "change" : "input";
    entry.control.addEventListener(eventName, () => clearFieldError(field));
  });

  if (form) {
    form.addEventListener("change", (event) => {
      if (event.target && event.target.name === "rating") {
        clearFieldError("rating");
        updateRatingHint();
      }
    });
  }

  if (messageInput) {
    messageInput.addEventListener("input", updateCounter);
    updateCounter();
  }

  if (ratingHint) updateRatingHint();

  if (form) {
    form.addEventListener("reset", () => {
      window.setTimeout(() => {
        clearAllErrors();
        updateCounter();
        updateRatingHint();
        if (submitBtn) submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = "Post to behaviour activity";
      }, 0);
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!submitBtn || submitBtn.disabled) return;

      setStatus("", "");
      const values = validateForm();
      if (!values) {
        setStatus("Please fix the highlighted fields and try again.", "error");
        const firstInvalid = form.querySelector('[aria-invalid="true"]');
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      submitBtn.disabled = true;
      if (submitLabel) submitLabel.textContent = "Posting…";

      try {
        const backend = window.CampusPassBackend;
        if (!backend || typeof backend.submitNote !== "function") throw new Error("Backend missing");
        const data = await backend.submitNote(values);

        const newId = data && data.item ? data.item.id : undefined;
        if (data) renderFeedback(data.items, data.stats, newId);
        form.reset();
        setStatus("Thank you! Your post is now on the behaviour wall.", "success");
        showToast("Behaviour activity posted");
        if (feedbackList) feedbackList.scrollTop = 0;
      } catch (error) {
        if (error && error.fields && typeof error.fields === "object") {
          Object.entries(error.fields).forEach(([field, text]) => setFieldError(field, text));
        }
        const message =
          error instanceof TypeError
            ? "We could not reach the server. Check your connection and try again."
            : (error && error.message) || "We could not post your note. Please try again.";
        setStatus(message, "error");
      } finally {
        submitBtn.disabled = false;
        if (submitLabel) submitLabel.textContent = "Post to behaviour activity";
      }
    });
  }

  /* Kick off the wall load */
  loadFeedback();
})();
