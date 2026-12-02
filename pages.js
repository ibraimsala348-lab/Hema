
"use strict";

/* =========================================
   SAHABA V3
   Pages Module - Products Management
   ========================================= */

(function () {
  window.Sahaba = window.Sahaba || {};

  const database = window.Sahaba.database;
  const inventory = window.Sahaba.inventory;
  const H = window.Sahaba.helpers;

  const pageDefinitions = {
    products: {
      title: "المنتجات والمخزون",
      description: "إدارة المنتجات والأسعار والكميات",
      target: "productsContent"
    },
    sales: {
      title: "المبيعات",
      description: "إدارة فواتير البيع وتسجيل المدفوعات",
      target: "salesContent"
    },
    purchases: {
      title: "المشتريات",
      description: "إدارة فواتير الشراء والموردين",
      target: "purchasesContent"
    },
    customers: {
      title: "العملاء",
      description: "إدارة بيانات العملاء",
      target: "customersContent"
    },
    suppliers: {
      title: "الموردون",
      description: "إدارة بيانات الموردين",
      target: "suppliersContent"
    },
    cash: {
      title: "الخزينة والسيولة",
      description: "متابعة حركة الأموال",
      target: "cashContent"
    },
    expenses: {
      title: "المصروفات",
      description: "تسجيل المصروفات",
      target: "expensesContent"
    },
    accounting: {
      title: "الحسابات والأرباح",
      description: "الملخصات والحسابات المالية",
      target: "accountingContent"
    },
    reports: {
      title: "التقارير والتحليلات",
      description: "تقارير النشاط والمخزون",
      target: "reportsContent"
    },
    inventory: {
      title: "الجرد والتسويات",
      description: "متابعة الجرد والكميات",
      target: "inventoryContent"
    },
    returns: {
      title: "المرتجعات والتالف",
      description: "إدارة المرتجعات",
      target: "returnsContent"
    },
    backup: {
      title: "النسخ الاحتياطي",
      description: "تصدير واستيراد البيانات",
      target: "backupContent"
    },
    settings: {
      title: "الإعدادات",
      description: "إعدادات البرنامج",
      target: "settingsContent"
    }
  };

  function getElement(id) {
    return document.getElementById(id);
  }

  function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;

    if (text !== undefined && text !== null) {
      element.textContent = String(text);
    }

    return element;
  }

  function createPageHeader(title, description) {
    const header = createElement("div", "section-header");
    const info = createElement("div", "section-header-info");

    info.appendChild(createElement("h2", "", title));
    info.appendChild(createElement("p", "", description));
    header.appendChild(info);

    return header;
  }

  function createPanel(title, description) {
    const panel = createElement("section", "panel");

    panel.appendChild(
      createElement("h3", "panel-title", title)
    );

    if (description) {
      panel.appendChild(
        createElement("p", "panel-description", description)
      );
    }

    return panel;
  }

  function createInput(labelText, name, type, placeholder) {
    const wrapper = createElement("div", "form-group");
    const label = createElement("label", "", labelText);
    const input = createElement("input", "form-control");

    input.name = name;
    input.type = type || "text";
    input.placeholder = placeholder || "";
    input.required = true;

    if (type === "number") {
      input.min = "0";
      input.step = "any";
    }

    label.htmlFor = "product-" + name;
    input.id = "product-" + name;

    wrapper.appendChild(label);
    wrapper.appendChild(input);

    return wrapper;
  }

  function createProductForm() {
    const form = createElement("form", "product-form");

    form.appendChild(createInput(
      "اسم المنتج",
      "name",
      "text",
      "مثال: H2O 220ml"
    ));

    form.appendChild(createInput(
      "التصنيف",
      "category",
      "text",
      "مثال: معطرات"
    ));

    form.appendChild(createInput(
      "سعر الشراء للوحدة",
      "unitCost",
      "number",
      "0"
    ));

    form.appendChild(createInput(
      "سعر البيع للوحدة",
      "sellingPrice",
      "number",
      "0"
    ));

    form.appendChild(createInput(
      "الكمية الافتتاحية",
      "quantity",
      "number",
      "0"
    ));

    form.appendChild(createInput(
      "حد التنبيه للمخزون",
      "minStock",
      "number",
      "5"
    ));

    form.appendChild(createInput(
      "وحدة القياس",
      "unit",
      "text",
      "قطعة"
    ));

    const button = createElement(
      "button",
      "btn btn-primary",
      "حفظ المنتج"
    );

    button.type = "submit";
    form.appendChild(button);

    return form;
  }

  function createMessage(text, type) {
    const message = createElement(
      "div",
      "panel-description",
      text
    );

    message.style.marginTop = "12px";
    message.style.padding = "10px";
    message.style.borderRadius = "10px";
    message.style.background =
      type === "error" ? "#512b35" : "#164b3a";

    return message;
  }

  function renderProducts(target, db) {
    const panel = createPanel(
      "إضافة منتج جديد",
      "أدخل بيانات المنتج والكمية الموجودة لديك."
    );

    const form = createProductForm();
    const messageArea = createElement("div", "");

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      try {
        const formData = new FormData(form);

        const name = String(formData.get("name") || "").trim();
        const category = String(formData.get("category") || "").trim();
        const unitCost = Number(formData.get("unitCost"));
        const sellingPrice = Number(formData.get("sellingPrice"));
        const quantity = Number(formData.get("quantity"));
        const minStock = Number(formData.get("minStock"));
        const unit = String(formData.get("unit") || "قطعة").trim();

        if (!name) {
          throw new Error("اسم المنتج مطلوب");
        }

        [
          unitCost,
          sellingPrice,
          quantity,
          minStock
        ].forEach(function (value) {
          if (!Number.isFinite(value) || value < 0) {
            throw new Error("تأكد من صحة الأسعار والكميات");
          }
        });

        const product = inventory.addProduct({
          name: name,
          category: category,
          sellingPrice: sellingPrice,
          minStock: minStock,
          unit: unit
        }, db);

        if (quantity > 0) {
          inventory.addStock(
            product.id,
            quantity,
            unitCost,
            db
          );
        }

        database.save(db);

        form.reset();

        renderAll(db);

        const updatedTarget = getElement("productsContent");

        if (updatedTarget) {
          const success = createMessage(
            "تم حفظ المنتج بنجاح.",
            "success"
          );

          updatedTarget.appendChild(success);
        }

      } catch (error) {
        messageArea.innerHTML = "";
        messageArea.appendChild(
          createMessage(error.message, "error")
        );
      }
    });

    panel.appendChild(form);
    panel.appendChild(messageArea);
    target.appendChild(panel);

    renderProductTable(target, db);
  }

  function renderProductTable(target, db) {
    const report = inventory.getInventoryReport(db);

    const panel = createPanel(
      "قائمة المنتجات",
      "المنتجات المسجلة وقيم المخزون الحالية."
    );

    const summary = createElement("div", "panel-description");

    summary.textContent =
      "عدد المنتجات: " + report.productCount +
      " | إجمالي الكميات: " + H.numberFormat(report.totalQuantity) +
      " | قيمة المخزون: " + H.money(report.totalValue);

    panel.appendChild(summary);

    if (!report.products.length) {
      panel.appendChild(
        createElement(
          "p",
          "panel-description",
          "لا توجد منتجات مسجلة حتى الآن."
        )
      );

      target.appendChild(panel);
      return;
    }

    const tableWrapper = createElement("div", "table-wrapper");
    const table = createElement("table", "data-table");

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    [
      "المنتج",
      "الكمية",
      "متوسط التكلفة",
      "سعر البيع",
      "قيمة المخزون",
      "الحالة"
    ].forEach(function (title) {
      headerRow.appendChild(createElement("th", "", title));
    });

    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    report.products.forEach(function (product) {
      const row = document.createElement("tr");

      [
        product.name,
        H.numberFormat(product.stock),
        H.money(product.averageCost),
        H.money(product.sellingPrice),
        H.money(product.inventoryValue),
        product.isLowStock ? "مخزون منخفض" : "متوفر"
      ].forEach(function (value) {
        row.appendChild(createElement("td", "", value));
      });

      tbody.appendChild(row);
    });

    table.appendChild(tbody);
    tableWrapper.appendChild(table);
    panel.appendChild(tableWrapper);

    target.appendChild(panel);
  }

  function renderGenericPage(key) {
    const definition = pageDefinitions[key];
    if (!definition) return false;

    const target = getElement(definition.target);
    if (!target) return false;

    target.innerHTML = "";

    target.appendChild(
      createPageHeader(
        definition.title,
        definition.description
      )
    );

    const panel = createPanel(
      definition.title,
      "سيتم تفعيل وظائف هذه الصفحة في المراحل القادمة."
    );

    target.appendChild(panel);

    return true;
  }

  function renderAll(db) {
    if (!db) db = database.load();

    Object.keys(pageDefinitions).forEach(function (key) {
      if (key === "products") {
        const target = getElement("productsContent");

        if (target) {
          target.innerHTML = "";
          target.appendChild(
            createPageHeader(
              pageDefinitions.products.title,
              pageDefinitions.products.description
            )
          );

          renderProducts(target, db);
        }
      } else {
        renderGenericPage(key);
      }
    });

    return true;
  }

  function showPage(pageKey) {
    const targetPage = getElement(pageKey);
    if (!targetPage) return false;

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

    if (activeLink) activeLink.classList.add("active");

    const title = getElement("pageTitle");

    if (title) {
      title.textContent = pageDefinitions[pageKey]
        ? pageDefinitions[pageKey].title
        : "لوحة التحكم";
    }

    return true;
  }

  window.Sahaba.pages = {
    definitions: pageDefinitions,
    createElement: createElement,
    createPanel: createPanel,
    renderGenericPage: renderGenericPage,
    renderAll: renderAll,
    showPage: showPage
  };

})();
