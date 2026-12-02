
"use strict";

/* =========================================
   SAHABA V3
   Dashboard Module
   Corrected Dashboard Engine
   ========================================= */

(function () {

  window.Sahaba = window.Sahaba || {};

  const helpers = window.Sahaba.helpers;
  const accounting = window.Sahaba.accounting;
  const inventory = window.Sahaba.inventory;
  const cash = window.Sahaba.cash;
  const database = window.Sahaba.database;

  function getDatabase() {
    if (!database || typeof database.load !== "function") {
      throw new Error("Database module is not available.");
    }

    return database.load();
  }

  function safeNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  // =========================================
  // بيانات لوحة التحكم
  // =========================================

  function getDashboardData(db) {

    db = db || getDatabase();

    const financial = accounting.getFinancialSummary(db);
    const stock = inventory.getInventoryReport(db);
    const cashReport = cash.getCashReport(db);

    const totalSales = accounting.getNetSales(db);
    const netProfit = accounting.getNetProfit(db);

    const customerDebts = accounting.getCustomerDebts(db);
    const supplierDebts = accounting.getSupplierDebts(db);

    const products = db.products || [];
    const lowStock = inventory.getLowStockProducts(db);

    return {

      cashBalance: safeNumber(cashReport.currentBalance),

      stockValue: safeNumber(stock.totalValue),

      totalSales: safeNumber(totalSales),

      netProfit: safeNumber(netProfit),

      productCount: products.length,

      lowStockCount: lowStock.length,

      customerDebts: safeNumber(customerDebts),

      supplierDebts: safeNumber(supplierDebts),

      financial: financial,

      stock: stock,

      cash: cashReport,

      recentOperations: getRecentOperations(db)

    };
  }

  // =========================================
  // آخر العمليات
  // =========================================

  function getRecentOperations(db) {

    const operations = [];

    function addOperation(type, title, item, amount, reference) {

      operations.push({

        type: type,

        title: title,

        date: item.date || item.createdAt,

        amount: safeNumber(amount),

        reference: reference || item.id || "بدون رقم"

      });

    }

    (db.sales || []).forEach(function (item) {
      addOperation(
        "sale",
        "فاتورة بيع",
        item,
        item.total,
        item.invoiceNumber
      );
    });

    (db.purchases || []).forEach(function (item) {
      addOperation(
        "purchase",
        "فاتورة شراء",
        item,
        item.total,
        item.invoiceNumber
      );
    });

    (db.expenses || []).forEach(function (item) {
      addOperation(
        "expense",
        "مصروف",
        item,
        item.amount,
        item.description
      );
    });

    (db.collections || []).forEach(function (item) {
      addOperation(
        "collection",
        "تحصيل من عميل",
        item,
        item.amount,
        item.customerName
      );
    });

    (db.cashTransactions || []).forEach(function (item) {

      // العمليات التي لها سجلات مستقلة بالفعل
      if (
        item.type === "sale_payment" ||
        item.type === "purchase_payment" ||
        item.type === "expense" ||
        item.type === "customer_collection"
      ) {
        return;
      }

      const types = {

        supplier_payment: "سداد لمورد",

        personal_withdrawal: "سحب شخصي",

        capital_injection: "إضافة رأس مال",

        other_income: "إيراد آخر"

      };

      const title = types[item.type];

      if (!title) return;

      addOperation(
        item.type,
        title,
        item,
        item.amount,
        item.description
      );

    });

    operations.sort(function (a, b) {

      const dateA = new Date(a.date || 0).getTime() || 0;
      const dateB = new Date(b.date || 0).getTime() || 0;

      return dateB - dateA;

    });

    return operations.slice(0, 8);
  }

  // =========================================
  // عرض النصوص
  // =========================================

  function setText(id, value) {

    const element = document.getElementById(id);

    if (!element) return;

    element.textContent = value;

  }

  // =========================================
  // تنسيق الأموال
  // =========================================

  function formatMoney(value) {

    if (helpers && typeof helpers.money === "function") {
      return helpers.money(safeNumber(value));
    }

    return safeNumber(value).toFixed(2) + " ج.م";

  }

  // =========================================
  // تنسيق التاريخ
  // =========================================

  function formatDate(value) {

    if (!value) return "—";

    if (helpers && typeof helpers.formatDate === "function") {
      return helpers.formatDate(value);
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleDateString("ar-EG");

  }

  // =========================================
  // عرض آخر العمليات
  // =========================================

  function renderRecentOperations(operations) {

    const container = document.getElementById("recentOperations");

    if (!container) return;

    if (!operations || operations.length === 0) {

      container.textContent = "لا توجد عمليات مسجلة حتى الآن.";

      return;

    }

    container.innerHTML = "";

    operations.forEach(function (operation) {

      const row = document.createElement("div");
      row.className = "recent-operation";

      const info = document.createElement("div");
      info.className = "recent-operation-info";

      const title = document.createElement("strong");
      title.textContent = operation.title;

      const reference = document.createElement("span");
      reference.textContent = String(
        operation.reference || "بدون رقم"
      );

      info.appendChild(title);
      info.appendChild(reference);

      const details = document.createElement("div");
      details.className = "recent-operation-details";

      const amount = document.createElement("strong");
      amount.textContent = formatMoney(operation.amount);

      const date = document.createElement("span");
      date.textContent = formatDate(operation.date);

      details.appendChild(amount);
      details.appendChild(date);

      row.appendChild(info);
      row.appendChild(details);

      container.appendChild(row);

    });

  }

  // =========================================
  // ملخص وتنبيهات لوحة التحكم
  // =========================================

  function renderSummary(data) {

    const container = document.getElementById("dashboardSummary");

    if (!container) return;

    const messages = [];

    if (data.lowStockCount > 0) {

      messages.push(
        "يوجد " + data.lowStockCount +
        " منتج يحتاج إلى مراجعة المخزون."
      );

    }

    if (data.customerDebts > 0) {

      messages.push(
        "إجمالي المبالغ المستحقة من العملاء: " +
        formatMoney(data.customerDebts)
      );

    }

    if (data.supplierDebts > 0) {

      messages.push(
        "إجمالي المبالغ المستحقة للموردين: " +
        formatMoney(data.supplierDebts)
      );

    }

    if (messages.length === 0) {

      messages.push(
        "لا توجد تنبيهات حالية في لوحة التحكم."
      );

    }

    container.textContent = messages.join(" ");

  }

  // =========================================
  // تحديث لوحة التحكم
  // =========================================

  function render(db) {

    try {

      const data = getDashboardData(db);

      setText("cashBalance", formatMoney(data.cashBalance));

      setText("stockValue", formatMoney(data.stockValue));

      setText("totalSales", formatMoney(data.totalSales));

      setText("netProfit", formatMoney(data.netProfit));

      setText("productCount", data.productCount);

      setText("lowStockCount", data.lowStockCount);

      setText("customerDebts", formatMoney(data.customerDebts));

      setText("supplierDebts", formatMoney(data.supplierDebts));

      renderRecentOperations(data.recentOperations);

      renderSummary(data);

      return data;

    } catch (error) {

      console.error("SAHABA Dashboard Error:", error);

      renderSummary({

        lowStockCount: 0,

        customerDebts: 0,

        supplierDebts: 0

      });

      return null;

    }

  }

  // =========================================
  // إتاحة الوظائف
  // =========================================

  window.Sahaba.dashboard = {

    getDashboardData: getDashboardData,

    getRecentOperations: getRecentOperations,

    render: render

  };

})();
