
"use strict";

/* =========================================
   SAHABA V3
   Cash Management Engine
   Corrected Cash & Debt Handling
   ========================================= */

window.Sahaba = window.Sahaba || {};

(function () {

  const H = window.Sahaba.helpers;

  if (!H) {
    throw new Error("helpers.js غير محمل");
  }

  function getDB() {
    return window.Sahaba.database.load();
  }

  function save(db) {
    window.Sahaba.database.save(db);
  }

  function round(value) {
    return H.roundMoney(Number(value) || 0);
  }

  function amount(value) {
    return H.positiveNumber(value, "المبلغ");
  }

  function safeSum(items, callback) {
    return items.reduce(function (total, item) {
      const value = Number(callback(item)) || 0;
      return total + value;
    }, 0);
  }

  // =========================================
  // رصيد الخزينة
  // =========================================

  function getBalance(db) {
    const database = db || getDB();

    const openingCash = Number(
      database.openingBalances.cash || 0
    );

    const transactions = database.cashTransactions || [];

    const balance = transactions.reduce(function (total, item) {
      const value = Number(item.amount) || 0;

      if (item.direction === "in") {
        return total + value;
      }

      if (item.direction === "out") {
        return total - value;
      }

      return total;
    }, openingCash);

    return round(balance);
  }

  // =========================================
  // إضافة حركة نقدية
  // =========================================

  function addMovement(data, db) {
    const database = db || getDB();

    const value = amount(data.amount);

    if (data.direction !== "in" && data.direction !== "out") {
      throw new Error("نوع الحركة النقدية غير صحيح");
    }

    const description = H.validText(
      data.description,
      "وصف الحركة"
    );

    if (!Array.isArray(database.cashTransactions)) {
      throw new Error("سجل الخزينة غير صالح");
    }

    if (
      data.direction === "out" &&
      getBalance(database) < value
    ) {
      throw new Error("رصيد الخزينة غير كافٍ");
    }

    const movement = {
      id: H.createId("CASH"),
      type: H.validText(data.type, "نوع العملية"),
      direction: data.direction,
      amount: value,
      description,
      referenceId: data.referenceId || null,
      referenceType: data.referenceType || null,
      date: data.date || H.currentDateTime(),
      createdAt: H.currentDateTime()
    };

    database.cashTransactions.push(movement);

    if (!db) {
      save(database);
    }

    return movement;
  }

  // =========================================
  // إضافة رأس مال
  // =========================================

  function addCapital(value, description) {
    const db = getDB();

    const movement = addMovement({
      type: "capital_injection",
      direction: "in",
      amount: value,
      description: description || "إضافة رأس مال جديد"
    }, db);

    save(db);

    return movement;
  }

  // =========================================
  // سحب شخصي
  // =========================================

  function addPersonalWithdrawal(value, description) {
    const db = getDB();

    const movement = addMovement({
      type: "personal_withdrawal",
      direction: "out",
      amount: value,
      description: description || "سحب شخصي"
    }, db);

    save(db);

    return movement;
  }

  // =========================================
  // المصروفات
  // =========================================

  function addExpense(value, description, category) {
    const db = getDB();

    const expenseAmount = amount(value);

    const expenseDescription = H.validText(
      description,
      "وصف المصروف"
    );

    const expense = {
      id: H.createId("EXP"),
      amount: expenseAmount,
      description: expenseDescription,
      category: String(category || "عام"),
      date: H.currentDateTime(),
      createdAt: H.currentDateTime()
    };

    const movement = addMovement({
      type: "expense",
      direction: "out",
      amount: expenseAmount,
      description: expenseDescription,
      referenceId: expense.id,
      referenceType: "expense"
    }, db);

    expense.cashMovementId = movement.id;

    db.expenses.push(expense);

    save(db);

    return expense;
  }

  // =========================================
  // حساب مديونية عميل
  // =========================================

  function getCustomerDebt(customerId, db) {
    const database = db || getDB();

    const customer = H.findById(
      database.customers,
      customerId
    );

    if (!customer) {
      throw new Error("العميل غير موجود");
    }

    const sales = database.sales.filter(function (sale) {
      return sale.customerId === customerId;
    });

    const salesTotal = safeSum(
      sales,
      sale => sale.total
    );

    const salesPaid = safeSum(
      sales,
      sale => sale.paid
    );

    const saleIds = new Set(
      sales.map(sale => sale.id)
    );

    const returns = safeSum(
      database.salesReturns.filter(function (item) {
        return saleIds.has(item.saleId);
      }),
      item => item.total
    );

    const collections = safeSum(
      database.collections.filter(function (item) {
        return item.customerId === customerId;
      }),
      item => item.amount
    );

    return round(Math.max(
      0,
      salesTotal - salesPaid - returns - collections
    ));
  }

  // =========================================
  // تحصيل من عميل
  // =========================================

  function collectFromCustomer(data) {
    const db = getDB();

    const customer = H.findById(
      db.customers,
      data.customerId
    );

    if (!customer) {
      throw new Error("العميل غير موجود");
    }

    const value = amount(data.amount);
    const availableDebt = getCustomerDebt(customer.id, db);

    if (value > availableDebt) {
      throw new Error(
        "المبلغ أكبر من مديونية العميل المتبقية: " +
        availableDebt
      );
    }

    const collection = {
      id: H.createId("COL"),
      customerId: customer.id,
      customerName: customer.name,
      amount: value,
      notes: String(data.notes || ""),
      date: H.currentDateTime(),
      createdAt: H.currentDateTime()
    };

    const movement = addMovement({
      type: "customer_collection",
      direction: "in",
      amount: value,
      description: "تحصيل من العميل: " + customer.name,
      referenceId: collection.id,
      referenceType: "collection",
      date: collection.date
    }, db);

    collection.cashMovementId = movement.id;

    db.collections.push(collection);

    save(db);

    return collection;
  }

  // =========================================
  // حساب مديونية مورد
  // =========================================

  function getSupplierDebt(supplierId, db) {
    const database = db || getDB();

    const supplier = H.findById(
      database.suppliers,
      supplierId
    );

    if (!supplier) {
      throw new Error("المورد غير موجود");
    }

    const purchases = database.purchases.filter(function (purchase) {
      return purchase.supplierId === supplierId;
    });

    const purchasesTotal = safeSum(
      purchases,
      item => item.total
    );

    const purchasesPaid = safeSum(
      purchases,
      item => item.paid
    );

    const purchaseIds = new Set(
      purchases.map(item => item.id)
    );

    const returns = safeSum(
      database.purchaseReturns.filter(function (item) {
        return purchaseIds.has(item.purchaseId);
      }),
      item => item.total
    );

    const payments = safeSum(
      database.cashTransactions.filter(function (item) {
        return item.type === "supplier_payment" &&
          item.referenceId === supplierId;
      }),
      item => item.amount
    );

    return round(Math.max(
      0,
      purchasesTotal - purchasesPaid - returns - payments
    ));
  }

  // =========================================
  // دفع مبلغ لمورد
  // =========================================

  function paySupplier(data) {
    const db = getDB();

    const supplier = H.findById(
      db.suppliers,
      data.supplierId
    );

    if (!supplier) {
      throw new Error("المورد غير موجود");
    }

    const value = amount(data.amount);
    const availableDebt = getSupplierDebt(supplier.id, db);

    if (value > availableDebt) {
      throw new Error(
        "المبلغ أكبر من مديونية المورد المتبقية: " +
        availableDebt
      );
    }

    const movement = addMovement({
      type: "supplier_payment",
      direction: "out",
      amount: value,
      description: "دفع للمورد: " + supplier.name,
      referenceId: supplier.id,
      referenceType: "supplier"
    }, db);

    save(db);

    return movement;
  }

  // =========================================
  // إيراد نقدي آخر
  // =========================================

  function addOtherIncome(value, description) {
    const db = getDB();

    const movement = addMovement({
      type: "other_income",
      direction: "in",
      amount: value,
      description: H.validText(description, "وصف الإيراد")
    }, db);

    save(db);

    return movement;
  }

  // =========================================
  // سجل الخزينة
  // =========================================

  function getCashHistory(db) {
    const database = db || getDB();

    return H.sortNewest(
      database.cashTransactions,
      "date"
    );
  }

  // =========================================
  // تقرير الخزينة
  // =========================================

  function getCashReport(db) {
    const database = db || getDB();

    const transactions = database.cashTransactions || [];

    const totalIn = round(safeSum(
      transactions.filter(item => item.direction === "in"),
      item => item.amount
    ));

    const totalOut = round(safeSum(
      transactions.filter(item => item.direction === "out"),
      item => item.amount
    ));

    return {
      openingCash: Number(
        database.openingBalances.cash || 0
      ),
      totalIn,
      totalOut,
      currentBalance: getBalance(database),
      transactionsCount: transactions.length
    };
  }

  // =========================================
  // إتاحة وظائف الخزينة
  // =========================================

  window.Sahaba.cash = {
    getBalance,
    addMovement,
    addCapital,
    addPersonalWithdrawal,
    addExpense,
    getCustomerDebt,
    collectFromCustomer,
    getSupplierDebt,
    paySupplier,
    addOtherIncome,
    getCashHistory,
    getCashReport
  };

})();
