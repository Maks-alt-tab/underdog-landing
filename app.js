/* =====================================================================
   app.js — рендер блоков из config.js + форма записи
   Заявка уходит на /api/lead (serverless-функция), которая стучится
   в Telegram Bot API. Токен бота в клиентском коде отсутствует.
   ===================================================================== */
(function () {
  "use strict";

  var S = window.SITE || {};
  var $  = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ------------------------------------------------------------------ */
  /* 1. Направления                                                     */
  /* ------------------------------------------------------------------ */
  function renderDirections() {
    var box = $("#directions-grid");
    if (!box || !S.directions) return;
    box.innerHTML = S.directions.map(function (d) {
      return '<article class="card' + (d.accent ? " card--accent" : "") + '" data-reveal>' +
        '<span class="card__tag">' + esc(d.tag) + "</span>" +
        '<h3 class="card__title">' + esc(d.title) + "</h3>" +
        '<p class="card__desc">' + esc(d.desc) + "</p>" +
        '<span class="card__meta">' + esc(d.meta) + "</span>" +
      "</article>";
    }).join("");
  }

  /* ------------------------------------------------------------------ */
  /* 2. Расписание                                                      */
  /* ------------------------------------------------------------------ */
  function renderSchedule() {
    var box = $("#sched");
    if (!box || !S.schedule) return;

    var maxSlots = 1;
    S.schedule.forEach(function (d) { maxSlots = Math.max(maxSlots, d.slots.length); });

    box.innerHTML = S.schedule.map(function (d) {
      var cells = d.slots.map(function (s) {
        return '<div class="sslot sslot--' + esc(s.kind || "adult") + '">' +
          '<span class="sslot__time">' + esc(s.time) + "</span>" +
          '<span class="sslot__title">' + esc(s.title) + "</span>" +
          (s.age ? '<span class="sslot__age">' + esc(s.age) + "</span>" : "") +
        "</div>";
      });
      for (var i = d.slots.length; i < maxSlots; i++) {
        cells.push(d.slots.length === 0
          ? '<div class="sempty' + (i === 0 ? " sempty--note" : "") + '">' + (i === 0 ? esc(d.note || "—") : "") + "</div>"
          : '<div class="sempty"></div>');
      }
      return '<div class="sday">' +
        '<div class="sday__head">' + esc(d.day) + "</div>" +
        cells.join("") +
      "</div>";
    }).join("");
  }

  /* ------------------------------------------------------------------ */
  /* 3. Цены                                                            */
  /* ------------------------------------------------------------------ */
  function renderPrices() {
    var box = $("#price-grid");
    if (!box || !S.prices) return;
    box.innerHTML = S.prices.map(function (p) {
      var list = (p.features || []).map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("");
      return '<article class="price' + (p.accent ? " price--accent" : "") + '" data-reveal>' +
        (p.badge ? '<span class="price__badge">' + esc(p.badge) + "</span>" : "") +
        '<h3 class="price__title">' + esc(p.title) + "</h3>" +
        '<div class="price__num">' + esc(p.price) + "</div>" +
        '<div class="price__unit">' + esc(p.unit) + "</div>" +
        '<p class="price__desc">' + esc(p.desc) + "</p>" +
        (list ? '<ul class="price__list">' + list + "</ul>" : "") +
        '<a class="btn btn--ghost" href="#booking">Записаться</a>' +
      "</article>";
    }).join("");
  }

  /* ------------------------------------------------------------------ */
  /* 4. Преимущества                                                    */
  /* ------------------------------------------------------------------ */
  function renderFeatures() {
    var box = $("#feat-grid");
    if (!box || !S.features) return;
    box.innerHTML = S.features.map(function (f) {
      return '<div class="feat__item" data-reveal>' +
        '<span class="feat__num">' + esc(f.num) + "</span>" +
        '<h3 class="feat__title">' + esc(f.title) + "</h3>" +
        '<p class="feat__text">' + esc(f.text) + "</p>" +
      "</div>";
    }).join("");
  }

  /* ------------------------------------------------------------------ */
  /* 5. Селекты формы                                                   */
  /* ------------------------------------------------------------------ */
  function fillSelects() {
    var dir = $("#f-direction");
    if (dir && S.directions) {
      dir.innerHTML = '<option value="">Подберите за меня</option>' +
        S.directions.map(function (d) {
          return '<option value="' + esc(d.title) + '">' + esc(d.title) + "</option>";
        }).join("");
    }
    var slot = $("#f-slot");
    if (slot && S.slotOptions) {
      slot.innerHTML = '<option value="">Не важно</option>' +
        S.slotOptions.map(function (s) {
          return '<option value="' + esc(s) + '">' + esc(s) + "</option>";
        }).join("");
    }
  }

  /* ------------------------------------------------------------------ */
  /* 6. Маска телефона                                                  */
  /* ------------------------------------------------------------------ */
  function digits(v) { return (v || "").replace(/\D/g, ""); }

  function formatPhone(value) {
    var d = digits(value);
    if (d[0] === "8") d = "7" + d.slice(1);
    if (d[0] !== "7") d = "7" + d;
    d = d.slice(0, 11);

    var tail = d.slice(1);
    var out = "+7";
    if (tail.length) out += " (" + tail.slice(0, 3);
    if (tail.length >= 3) out += ")";
    if (tail.length > 3) out += " " + tail.slice(3, 6);
    if (tail.length > 6) out += "-" + tail.slice(6, 8);
    if (tail.length > 8) out += "-" + tail.slice(8, 10);
    return out;
  }

  function isPhoneValid(v) { return digits(v).length === 11; }

  /* ------------------------------------------------------------------ */
  /* 7. Форма                                                           */
  /* ------------------------------------------------------------------ */
  function initForm() {
    var form = $("#lead-form");
    if (!form) return;

    var phone = $("#f-phone");
    var status = $("#form-status");
    var done = $("#form-done");
    var btn = $("#submit-btn");

    if ($("#f-ts")) $("#f-ts").value = String(Date.now());
    if ($("#f-page")) {
      $("#f-page").value = location.href + (document.referrer ? " | from: " + document.referrer : "");
    }

    phone.addEventListener("input", function () {
      var atEnd = this.selectionStart === this.value.length;
      this.value = formatPhone(this.value);
      if (atEnd) {
        try { this.setSelectionRange(this.value.length, this.value.length); } catch (e) {}
      }
    });
    phone.addEventListener("blur", function () {
      if (digits(this.value).length <= 1) this.value = "";
    });

    function setErr(name, msg) {
      var field = form.querySelector("#f-" + name);
      var slot = form.querySelector('[data-err="' + name + '"]');
      if (slot) slot.textContent = msg || "";
      if (field) {
        var wrap = field.closest(".field");
        if (wrap) wrap.classList.toggle("has-error", !!msg);
      }
    }

    function validate() {
      var ok = true;
      var name = form.elements.name.value.trim();
      var ph = form.elements.phone.value;

      if (name.length < 2) { setErr("name", "Как к вам обращаться?"); ok = false; }
      else setErr("name", "");

      if (!isPhoneValid(ph)) { setErr("phone", "Введите телефон полностью"); ok = false; }
      else setErr("phone", "");

      return ok;
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (status) status.textContent = "";

      if (!validate()) {
        var firstErr = form.querySelector(".has-error input");
        if (firstErr) firstErr.focus();
        return;
      }

      var fd = new FormData(form);
      var payload = {
        name: String(fd.get("name") || "").trim(),
        phone: String(fd.get("phone") || ""),
        direction: String(fd.get("direction") || ""),
        age: String(fd.get("age") || ""),
        slot: String(fd.get("slot") || ""),
        comment: String(fd.get("comment") || "").trim(),
        company: String(fd.get("company") || ""),
        ts: Number(fd.get("ts") || 0),
        page: String(fd.get("page") || "")
      };

      form.classList.add("is-loading");
      if (btn) btn.textContent = "Отправляем…";

      fetch("/api/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false }; }).then(function (data) {
            return { ok: r.ok && data && data.ok, data: data };
          });
        })
        .then(function (res) {
          if (!res.ok) throw new Error((res.data && res.data.error) || "send_failed");
          form.hidden = true;
          if (done) {
            done.hidden = false;
            done.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          if (window.ym) { try { window.ym(0, "reachGoal", "lead"); } catch (e) {} }
          if (window.gtag) { try { window.gtag("event", "lead"); } catch (e) {} }
        })
        .catch(function (err) {
          if (status) {
            status.innerHTML = "Не удалось отправить заявку. Позвоните нам: " +
              '<a href="tel:' + (S.contacts && S.contacts.phoneRaw ? S.contacts.phoneRaw : "") + '" style="color:#EDE9E2;border-bottom:1px solid #E0312A">' +
              esc(S.contacts ? S.contacts.phone : "") + "</a> или напишите в Telegram.";
          }
          try { console.warn("[lead] " + err.message); } catch (e) {}
        })
        .finally(function () {
          form.classList.remove("is-loading");
          if (btn) btn.textContent = "Отправить заявку";
        });
    });

    var again = $("#form-again");
    if (again) {
      again.addEventListener("click", function () {
        form.reset();
        if ($("#f-ts")) $("#f-ts").value = String(Date.now());
        form.hidden = false;
        if (done) done.hidden = true;
        if (status) status.textContent = "";
        $$(".field", form).forEach(function (f) { f.classList.remove("has-error"); });
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 8. Хедер, меню, анимации                                           */
  /* ------------------------------------------------------------------ */
  function initChrome() {
    var hdr = $("#hdr");
    var burger = $("#burger");
    var nav = $("#nav");

    function onScroll() {
      if (hdr) hdr.classList.toggle("is-stuck", window.scrollY > 10);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (burger && nav) {
      burger.addEventListener("click", function () {
        var open = nav.classList.toggle("is-open");
        burger.setAttribute("aria-expanded", open ? "true" : "false");
      });
      $$("a", nav).forEach(function (a) {
        a.addEventListener("click", function () {
          nav.classList.remove("is-open");
          burger.setAttribute("aria-expanded", "false");
        });
      });
    }

    var year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());

    // появление блоков
    var items = $$("[data-reveal]");
    if (!("IntersectionObserver" in window) || !items.length) {
      items.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: .08 });

    items.forEach(function (el, i) {
      el.style.transitionDelay = (i % 6) * 45 + "ms";
      io.observe(el);
    });

    // страховка: если наблюдатель почему-то не сработал — показываем всё
    setTimeout(function () {
      items.forEach(function (el) {
        if (!el.classList.contains("is-in") && el.getBoundingClientRect().top < window.innerHeight) {
          el.classList.add("is-in");
        }
      });
    }, 2500);
  }

  /* ------------------------------------------------------------------ */
  /* init                                                               */
  /* ------------------------------------------------------------------ */
  function init() {
    renderDirections();
    renderSchedule();
    renderPrices();
    renderFeatures();
    fillSelects();
    initForm();
    initChrome();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
