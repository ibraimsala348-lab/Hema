
"use strict";

/* =========================================
   SAHABA V3
   Accounting Engine
   Weighted Average Cost
   Corrected Debt Calculations
   ========================================= */

window.Sahaba = window.Sahaba || {};

(function () {

  const H = window.Sahaba.helpers;

  if (!H) {
    throw new Error("يجب تحميل helpers.js قبل accounting.js");
  }

  // تحويل القيمة إلى رقم مالي آمن
  function number(value) {
    const result = Number(value);
    return Number.isFinite(result) && result > 0 ? result : 0;
  }

  // تقريب النتائج المالية
  function round(value) {
    return H.roundMoney(number(value));
  }

  // التأكد من قاعدة البيانات
  function getDB(db) {
    const database = db || window.Sahaba.database.load();

    if (!database) {
      throw new Error("قاعدة البيانات غير متاحة.");
    }

    window.Sahaba.database.validate(database);

    return database;
  }

  // جمع آمن
  function sum(items, callback) {
    if (!Array.isArray(items)) return 0;

    return items.reduce(function (total, item) {
      return total + number(callback(item));
    }, 0);
  }

  // إجمالي عناصر الفاتورة
  function calculateItemsTotal(items) {
    if (!Array.isArray(items)) return 0;

    return round(items.reduce(function (total, item) {
      return total +
        number(item.quantity) *
        number(item.price);
    }, 0));
  }

  // إجمالي المبيعات
  function getGrossSales(db) {
    const database = getDB(db);

    return round(sum(database.sales, item => item.total));
  }

  // مرتجعات المبيعات
  function getSalesReturns(db) {
    const database = getDB(db);

    return round(sum(database.salesReturns, item => item.total));
  }

  // صافي المبيعات
  function getNetSales(db) {
    return round(
      getGrossSales(db) - getSalesReturns(db)
    );
  }

  // إجمالي المشتريات
  function getGrossPurchases(db) {
    const database = getDB(db);

    return round(sum(database.purchases, item => item.total));
  }

  // مرتجعات المشتريات
  function getPurchaseReturns(db) {
    const database = getDB(db);

    return round(sum(database.purchaseReturns, item => item.total));
  }

  // تكلفة البضاعة المباعة بعد خصم تكلفة المرتجعات
  function getCostOfGoodsSold(db) {
    const database = getDB(db);

    const salesCost = sum(
      database.sales,
      item => item.costTotal
    );

    const returnedCost = sum(
      database.salesReturns,
      item => item.costTotal
    );

    return round(Math.max(0, salesCost - returnedCost));
  }

  // المصروفات
  function getExpenses(db) {
    const database = getDB(db);

    return round(sum(
      database.expenses,
      item => item.amount
    ));
  }

  // مجمل الربح
  function getGrossProfit(db) {
    return round(
      getNetSales(db) - getCostOfGoodsSold(db)
    );
  }

  // صافي الربح
  function getNetProfit(db) {
    return round(
      getGrossProfit(db) - getExpenses(db)
    );
  }

  // تحصيلات العملاء اللاحقة
  function getCollections(db) {
    const database = getDB(db);

    return round(sum(
      database.collections,
      item => item.amount
    ));
  }

  // المدفوع وقت تسجيل فواتير البيع
  function getDirectSalePayments(db) {
    const database = getDB(db);

    return round(sum(
      database.sales,
      item => item.paid
    ));
  }

  // المدفوع وقت تسجيل فواتير الشراء
  function getPurchasePayments(db) {
    const database = getDB(db);

    return round(sum(
      database.purchases,
      item => item.paid
    ));
  }

  // المدفوعات اللاحقة للموردين
  function getSupplierPayments(db) {
    const database = getDB(db);

    return round(sum(
      database.cashTransactions.filter(function (item) {
        return item.type === "supplier_payment";
      }),
      item => item.amount
    ));
  }

  /*
   * ديون العملاء:
   * مديونية الفواتير بعد الدفعة الأولى
   * ناقص التحصيلات اللاحقة
   * ناقص مرتجعات المبيعات
   *
   * لا يتم تعديل sale.paid عند تسجيل التحصيلات.
   */

  function getCustomerDebts(db) {
    const database = getDB(db);

    const invoiceDebts = sum(
      database.sales,
      function (sale) {
        return Math.max(
          0,
          number(sale.total) - number(sale.paid)
        );
      }
    );

    const collections = sum(
      database.collections,
      item => item.amount
    );

    const returns = sum(
      database.salesReturns,
      item => item.total
    );

    return round(Math.max(
      0,
      invoiceDebts - collections - returns
    ));
  }

  /*
   * ديون الموردين:
   * مديونية فواتير الشراء بعد الدفعة الأولى
   * ناقص المدفوعات اللاحقة
   * ناقص مرتجعات المشتريات
   *
   * لا يتم تعديل purchase.paid عند تسجيل
   * المدفوعات اللاحقة للموردين.
   */

  function getSupplierDebts(db) {
    const database = getDB(db);

    const invoiceDebts = sum(
      database.purchases,
      function (purchase) {
        return Math.max(
          0,
          number(purchase.total) - number(purchase.paid)
        );
      }
    );

    const payments = sum(
      database.cashTransactions.filter(function (item) {
        return item.type === "supplier_payment";
      }),
      item => item.amount
    );

    const returns = sum(
      database.purchaseReturns,
      item => item.total
    );

    return round(Math.max(
      0,
      invoiceDebts - payments - returns
    ));
  }

  // قيمة المخزون بسعر التكلفة
  function getInventoryValue(db) {
    const database = getDB(db);

    return round(sum(
      database.products,
      function (product) {
        return number(product.stock) *
          number(product.averageCost);
      }
    ));
  }

  // إجمالي الوحدات الموجودة بالمخزون
  function getInventoryQuantity(db) {
    const database = getDB(db);

    return round(sum(
      database.products,
      item => item.stock
    ));
  }

  // رأس المال الافتتاحي
  function getOpeningCapital(db) {
    const database = getDB(db);

    return number(
      database.openingBalances &&
      database.openingBalances.capital
    );
  }

  // السحوبات الشخصية
  function getPersonalWithdrawals(db) {
    const database = getDB(db);

    return round(sum(
      database.cashTransactions.filter(function (item) {
        return item.type === "personal_withdrawal";
      }),
      item => item.amount
    ));
  }

  // ملخص الحسابات الشامل
  function getFinancialSummary(db) {
    const database = getDB(db);

    const grossSales = getGrossSales(database);
    const salesReturns = getSalesReturns(database);
    const netSales = getNetSales(database);

    const grossPurchases = getGrossPurchases(database);
    const purchaseReturns = getPurchaseReturns(database);

    const costOfGoodsSold = getCostOfGoodsSold(database);
    const grossProfit = getGrossProfit(database);
    const expenses = getExpenses(database);
    const netProfit = getNetProfit(database);

    return {
      grossSales,
      salesReturns,
      netSales,

      grossPurchases,
      purchaseReturns,

      costOfGoodsSold,
      grossProfit,
      expenses,
      netProfit,

      directSalePayments: getDirectSalePayments(database),
      collections: getCollections(database),

      purchasePayments: getPurchasePayments(database),
      supplierPayments: getSupplierPayments(database),

      inventoryValue: getInventoryValue(database),
      inventoryQuantity: getInventoryQuantity(database),

      customerDebts: getCustomerDebts(database),
      supplierDebts: getSupplierDebts(database),

      openingCapital: getOpeningCapital(database),
      personalWithdrawals: getPersonalWithdrawals(database)
    };
  }

  // إتاحة المحرك لباقي ملفات البرنامج
  window.Sahaba.accounting = {

    calculateItemsTotal,

    getGrossSales,
    getSalesReturns,
    getNetSales,

    getGrossPurchases,
    getPurchaseReturns,

    getCostOfGoodsSold,
    getExpenses,
    getGrossProfit,
    getNetProfit,

    getCollections,
    getDirectSalePayments,
    getPurchasePayments,
    getSupplierPayments,

    getCustomerDebts,
    getSupplierDebts,

    getInventoryValue,
    getInventoryQuantity,

    getOpeningCapital,
    getPersonalWithdrawals,

    getFinancialSummary
  };

})();
