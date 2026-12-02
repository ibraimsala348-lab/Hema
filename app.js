
"use strict";

/* =========================================
   SAHABA V3
   Main Application Controller - FIXED
   ========================================= */

(function () {
  window.Sahaba = window.Sahaba || {};

  const database = window.Sahaba.database;
  const dashboard = window.Sahaba.dashboard;
  const pages = window.Sahaba.pages;

  let currentPage = "dashboard";
  let initialized = false;

  const pageTitles = {
    dashboard: "لوحة التحكم",
    products: "المنتجات والمخزون",
    sales: "المبيعات",
    purchases: "المشتريات",
    customers: "العملاء",
    suppliers: "الموردون",
    cash: "الخزينة والسيولة",
    expenses: "المصروفات",
    accounting: "الحسابات والأرباح",
    reports: "التقارير والتحليلات",
    inventory: "الجرد والتسويات",
    returns: "المرتجعات والتالف",
    backup: "النسخ الاحتياطي",
    settings: "الإعدادات"
  };

  function notify(message, type) {
    const area = document.getElementById("notificationArea");

    if (!area) {
      console.log(message);
      return;
    }

    const notification = document.createElement("div");
    notification.className = "notification " + (type || "info");
    notification.textContent = message;

    area.appendChild(notification);

    requestAnimationFrame(function () {
      notification.classList.add("show");
    });

    window.setTimeout(function () {
      notification.classList.remove("show");

      window.setTimeout(function () {
        notification.remove();
      }, 300);
    }, 3000);
  }

  function updateDate() {
    const element = document.getElementById("todayDate");

    if (!element) return;

    element.textContent = new Date().toLocaleDateString("ar-EG", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }

  function loadDatabase() {
    try {
      if (!database || typeof database.load !== "function") {
        throw new Error("Database module is unavailable.");
      }

      return database.load();

    } catch (error) {
      console.error("SAHABA Database Error:", error);
      notify("تعذر تحميل البيانات. التنقل بين الصفحات سيظل متاحًا.", "error");
      return null;
    }
  }

  function navigateTo(pageKey) {
    const targetPage = document.getElementById(pageKey);

    if (!targetPage || !pageTitles[pageKey]) {
      notify("الصفحة المطلوبة غير موجودة.", "error");
      return false;
    }

    document.querySelectorAll(".page").forEach(function (page) {
      page.classList.remove("active");
    });

    document.querySelectorAll("[data-page]").forEach(function (link) {
      link.classList.remove("active");
    });

    targetPage.classList.add("active");

    const activeLink = document.querySelector(
      '[data-page="' + pageKey + '"]'
    );

    if (activeLink) {
      activeLink.classList.add("active");
    }

    const title = document.getElementById("pageTitle");

    if (title) {
      title.textContent = pageTitles[pageKey];
    }

    currentPage = pageKey;

    closeSidebar();

    return true;
  }

  function setupNavigation() {
    document.querySelectorAll("[data-page]").forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();

        const pageKey = link.getAttribute("data-page");
        navigateTo(pageKey);
      });
    });
  }

  function openSidebar() {
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebarOverlay");

    if (sidebar) sidebar.classList.add("open");
    if (overlay) overlay.classList.add("active");
  }

  function closeSidebar() {
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebarOverlay");

    if (sidebar) sidebar.classList.remove("open");
    if (overlay) overlay.classList.remove("active");
  }

  function setupSidebar() {
    const toggle = document.getElementById("menuToggle");
    const overlay = document.getElementById("sidebarOverlay");

    if (toggle) {
      toggle.addEventListener("click", openSidebar);
    }

    if (overlay) {
      overlay.addEventListener("click", closeSidebar);
    }
  }

  function setupGlobalEvents() {
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeSidebar();
      }
    });
  }

  function refreshPages(db) {
    try {
      if (pages && typeof pages.renderAll === "function" && db) {
        pages.renderAll(db);
      }
    } catch (error) {
      console.error("SAHABA Pages Error:", error);
    }
  }

  function refreshDashboard(db) {
    try {
      if (dashboard && typeof dashboard.render === "function") {
        dashboard.render(db);
      }
    } catch (error) {
      console.error("SAHABA Dashboard Error:", error);
    }
  }

  function setupApp() {
    if (initialized) return;

    initialized = true;

    // ربط الأزرار أولًا قبل تحميل قاعدة البيانات
    updateDate();
    setupNavigation();
    setupSidebar();
    setupGlobalEvents();

    // فتح لوحة التحكم
    navigateTo("dashboard");

    // تحميل البيانات بعد تشغيل التنقل
    const db = loadDatabase();

    if (db) {
      refreshPages(db);
      refreshDashboard(db);
    }

    console.log("SAHABA V3 navigation initialized.");
  }

  window.Sahaba.app = {
    initialize: setupApp,
    navigateTo: navigateTo,
    refreshDashboard: refreshDashboard,
    refreshPages: refreshPages,
    notify: notify,
    openSidebar: openSidebar,
    closeSidebar: closeSidebar,
    getCurrentPage: function () {
      return currentPage;
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setupApp);
  } else {
    setupApp();
  }

})();
