
"use strict";

/* =========================================
   SAHABA V4
   Cash Management Engine
   Customer & Supplier Credit System
   ========================================= */

window.Sahaba = window.Sahaba || {};

(function () {

  const H = window.Sahaba.helpers;

  if (!H) {
    throw new Error("helpers.js غير محمل");
  }

  // =========================================
  // أدوات مساعدة
  // =========================================

  function getDB(db) {
    return db || window.Sahaba.database.load();
  }

  function save(db, shouldSave) {
    if (shouldSave) {
      window.Sahaba.database.save(db);
    }
  }

  function number(value) {
    const result = Number(value);
    return Number.isFinite(result) ? result : 0;
  }

  function round(value) {
    return Math.round((number(value) + Number.EPSILON) * 100) / 100;
  }

  function createId(prefix) {
    return prefix + "_" + Date.now() + "_" +
      Math.random().toString(36).slice(2, 8);
  }

  function validateAmount(amount) {
    const value = round(amount);

    if (value <= 0) {
      throw new Error("يجب إدخال مبلغ أكبر من صفر.");
    }

    return value;
  }

  // =========================================
  // رصيد الخزنة
  // =========================================

  function getBalance(db) {

    db = getDB(db);

    let balance = number(db.openingBalances.cash);

    db.cashTransactions.forEach(function (item) {

      const amount = number(item.amount);

      if (item.direction === "in") {
        balance += amount;
      } else if (item.direction === "out") {
        balance -= amount;
      }

    });

    return round(balance);

  }

  // =========================================
  // تسجيل حركة نقدية
  // =========================================

  function addMovement(data, db) {

    const shouldSave = !db;
    db = getDB(db);

    if (!data || typeof data !== "object") {
      throw new Error("بيانات الحركة غير صحيحة.");
    }

    const amount = validateAmount(data.amount);

    if (
      data.direction !== "in" &&
      data.direction !== "out"
    ) {
      throw new Error("اتجاه الحركة النقدية غير صحيح.");
    }

    if (!data.description) {
      throw new Error("يجب كتابة وصف الحركة.");
    }

    if (data.direction === "out" && getBalance(db) < amount) {
      throw new Error("رصيد الخزنة غير كافٍ.");
    }

    const movement = {
      id: createId("CASH"),
      type: data.type || "other",
      direction: data.direction,
      amount: amount,
      description: String(data.description),
      referenceId: data.referenceId || null,
      referenceType: data.referenceType || null,
      date: data.date || new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    db.cashTransactions.push(movement);

    save(db, shouldSave);

    return movement;

  }

  // =========================================
  // إضافة رأس مال
  // =========================================

  function addCapital(amount, description, db) {

    return addMovement({
      type: "capital",
      direction: "in",
      amount: amount,
      description: description || "إضافة رأس مال"
    }, db);

  }

  // =========================================
  // سحب شخصي
  // =========================================

  function addPersonalWithdrawal(amount, description, db) {

    return addMovement({
      type: "personal_withdrawal",
      direction: "out",
      amount: amount,
      description: description || "مسحوبات شخصية"
    }, db);

  }

  // =========================================
  // تسجيل مصروف
  // =========================================

  function addExpense(data, db) {

    const shouldSave = !db;
    db = getDB(db);

    const amount = validateAmount(data.amount);

    if (getBalance(db) < amount) {
      throw new Error("رصيد الخزنة غير كافٍ.");
    }

    const expense = {
      id: createId("EXP"),
      name: data.name || "مصروف",
      category: data.category || "عام",
      amount: amount,
      notes: data.notes || "",
      date: data.date || new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    db.expenses.push(expense);

    addMovement({
      type: "expense",
      direction: "out",
      amount: amount,
      description: expense.name,
      referenceId: expense.id,
      referenceType: "expense",
      date: expense.date
    }, db);

    save(db, shouldSave);

    return expense;

  }

  // =========================================
  // رصيد العميل المستحق
  // =========================================

  function getCustomerDebt(customerId, db) {

    db = getDB(db);

    const customers = customerId
      ? db.customers.filter(function (item) {
          return item.id === customerId;
        })
      : db.customers;

    let totalDebt = 0;

    customers.forEach(function (customer) {

      let debt = number(customer.openingBalance);

      db.sales.forEach(function (sale) {

        if (sale.customerId !== customer.id) return;

        debt += Math.max(
          0,
          number(sale.total) - number(sale.paid)
        );

        const returned = db.salesReturns
          .filter(function (item) {
            return item.saleId === sale.id;
          })
          .reduce(function (sum, item) {
            return sum + number(item.total);
          }, 0);

        debt -= returned;

      });

      const collections = db.collections
        .filter(function (item) {
          return item.customerId === customer.id;
        })
        .reduce(function (sum, item) {
          return sum + number(item.amount);
        }, 0);

      debt -= collections;

      totalDebt += Math.max(0, debt);

    });

    return round(totalDebt);

  }

  // =========================================
  // تحصيل من عميل
  // =========================================

  function collectFromCustomer(customerId, amount, db) {

    const shouldSave = !db;
    db = getDB(db);

    const customer = db.customers.find(function (item) {
      return item.id === customerId;
    });

    if (!customer) {
      throw new Error("العميل غير موجود.");
    }

    amount = validateAmount(amount);

    const debt = getCustomerDebt(customerId, db);

    if (amount > debt) {
      throw new Error("المبلغ أكبر من مديونية العميل.");
    }

    const collection = {
      id: createId("COL"),
      customerId: customerId,
      customerName: customer.name || "",
      amount: amount,
      date: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    db.collections.push(collection);

    addMovement({
      type: "customer_collection",
      direction: "in",
      amount: amount,
      description: "تحصيل من العميل: " + customer.name,
      referenceId: customerId,
      referenceType: "customer",
      date: collection.date
    }, db);

    save(db, shouldSave);

    return collection;

  }

  // =========================================
  // رصيد العميل الدائن
  // =========================================

  function getCustomerCredit(customerId, db) {

    db = getDB(db);

    return round(
      db.customerCredits
        .filter(function (item) {
          return (
            item.customerId === customerId &&
            item.status !== "cancelled"
          );
        })
        .reduce(function (sum, item) {
          return sum + Math.max(0, number(item.remaining));
        }, 0)
    );

  }

  // =========================================
  // إضافة رصيد دائن للعميل
  // =========================================

  function addCustomerCredit(customerId, amount, referenceId, db) {

    const shouldSave = !db;
    db = getDB(db);

    const customer = db.customers.find(function (item) {
      return item.id === customerId;
    });

    if (!customer) {
      throw new Error("العميل غير موجود.");
    }

    amount = validateAmount(amount);

    const credit = {
      id: createId("CC"),
      customerId: customerId,
      customerName: customer.name || "",
      amount: amount,
      remaining: amount,
      referenceId: referenceId || null,
      status: "active",
      date: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    db.customerCredits.push(credit);

    save(db, shouldSave);

    return credit;

  }

  // =========================================
  // رد رصيد دائن للعميل
  // =========================================

  function refundCustomerCredit(customerId, amount, db) {

    const shouldSave = !db;
    db = getDB(db);

    const customer = db.customers.find(function (item) {
      return item.id === customerId;
    });

    if (!customer) {
      throw new Error("العميل غير موجود.");
    }

    amount = validateAmount(amount);

    const available = getCustomerCredit(customerId, db);

    if (amount > available) {
      throw new Error("المبلغ أكبر من رصيد العميل الدائن.");
    }

    if (getBalance(db) < amount) {
      throw new Error("رصيد الخزنة غير كافٍ لرد المبلغ.");
    }

    let remainingToRefund = amount;

    db.customerCredits.forEach(function (credit) {

      if (
        credit.customerId !== customerId ||
        remainingToRefund <= 0
      ) {
        return;
      }

      const availableCredit = Math.max(
        0,
        number(credit.remaining)
      );

      const deduction = Math.min(
        availableCredit,
        remainingToRefund
      );

      credit.remaining = round(
        availableCredit - deduction
      );

      if (credit.remaining <= 0) {
        credit.remaining = 0;
        credit.status = "settled";
      }

      remainingToRefund = round(
        remainingToRefund - deduction
      );

    });

    addMovement({
      type: "customer_credit_refund",
      direction: "out",
      amount: amount,
      description: "رد رصيد دائن للعميل: " + customer.name,
      referenceId: customerId,
      referenceType: "customer",
      date: new Date().toISOString()
    }, db);

    save(db, shouldSave);

    return {
      success: true,
      amount: amount,
      remainingCredit: getCustomerCredit(customerId, db)
    };

  }

  // =========================================
  // رصيد المورد المستحق
  // =========================================

  function getSupplierDebt(supplierId, db) {

    db = getDB(db);

    const suppliers = supplierId
      ? db.suppliers.filter(function (item) {
          return item.id === supplierId;
        })
      : db.suppliers;

    let totalDebt = 0;

    suppliers.forEach(function (supplier) {

      let debt = number(supplier.openingBalance);

      db.purchases.forEach(function (purchase) {

        if (purchase.supplierId !== supplier.id) return;

        debt += Math.max(
          0,
          number(purchase.total) - number(purchase.paid)
        );

        const returned = db.purchaseReturns
          .filter(function (item) {
            return item.purchaseId === purchase.id;
          })
          .reduce(function (sum, item) {
            return sum + number(item.total);
          }, 0);

        debt -= returned;

      });

      const payments = db.cashTransactions
        .filter(function (item) {
          return (
            item.type === "supplier_payment" &&
            item.referenceId === supplier.id &&
            item.direction === "out"
          );
        })
        .reduce(function (sum, item) {
          return sum + number(item.amount);
        }, 0);

      debt -= payments;

      totalDebt += Math.max(0, debt);

    });

    return round(totalDebt);

  }

  // =========================================
  // سداد مورد
  // =========================================

  function paySupplier(supplierId, amount, db) {

    const shouldSave = !db;
    db = getDB(db);

    const supplier = db.suppliers.find(function (item) {
      return item.id === supplierId;
    });

    if (!supplier) {
      throw new Error("المورد غير موجود.");
    }

    amount = validateAmount(amount);

    const debt = getSupplierDebt(supplierId, db);

    if (amount > debt) {
      throw new Error("المبلغ أكبر من مديونية المورد.");
    }

    const movement = addMovement({
      type: "supplier_payment",
      direction: "out",
      amount: amount,
      description: "سداد للمورد: " + supplier.name,
      referenceId: supplierId,
      referenceType: "supplier",
      date: new Date().toISOString()
    }, db);

    save(db, shouldSave);

    return movement;

  }

  // =========================================
  // رصيد المورد الدائن
  // =========================================

  function getSupplierCredit(supplierId, db) {

    db = getDB(db);

    return round(
      db.supplierCredits
        .filter(function (item) {
          return (
            item.supplierId === supplierId &&
            item.status !== "cancelled"
          );
        })
        .reduce(function (sum, item) {
          return sum + Math.max(0, number(item.remaining));
        }, 0)
    );

  }

  // =========================================
  // إضافة رصيد دائن عند المورد
  // =========================================

  function addSupplierCredit(supplierId, amount, referenceId, db) {

    const shouldSave = !db;
    db = getDB(db);

    const supplier = db.suppliers.find(function (item) {
      return item.id === supplierId;
    });

    if (!supplier) {
      throw new Error("المورد غير موجود.");
    }

    amount = validateAmount(amount);

    const credit = {
      id: createId("SC"),
      supplierId: supplierId,
      supplierName: supplier.name || "",
      amount: amount,
      remaining: amount,
      referenceId: referenceId || null,
      status: "active",
      date: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    db.supplierCredits.push(credit);

    save(db, shouldSave);

    return credit;

  }

  // =========================================
  // استلام رصيد دائن من المورد
  // =========================================

  function receiveSupplierCredit(supplierId, amount, db) {

    const shouldSave = !db;
    db = getDB(db);

    const supplier = db.suppliers.find(function (item) {
      return item.id === supplierId;
    });

    if (!supplier) {
      throw new Error("المورد غير موجود.");
    }

    amount = validateAmount(amount);

    const available = getSupplierCredit(supplierId, db);

    if (amount > available) {
      throw new Error("المبلغ أكبر من رصيد المورد الدائن.");
    }

    let remainingToReceive = amount;

    db.supplierCredits.forEach(function (credit) {

      if (
        credit.supplierId !== supplierId ||
        remainingToReceive <= 0
      ) {
        return;
      }

      const availableCredit = Math.max(
        0,
        number(credit.remaining)
      );

      const deduction = Math.min(
        availableCredit,
        remainingToReceive
      );

      credit.remaining = round(
        availableCredit - deduction
      );

      if (credit.remaining <= 0) {
        credit.remaining = 0;
        credit.status = "settled";
      }

      remainingToReceive = round(
        remainingToReceive - deduction
      );

    });

    addMovement({
      type: "supplier_credit_received",
      direction: "in",
      amount: amount,
      description: "استرداد رصيد من المورد: " + supplier.name,
      referenceId: supplierId,
      referenceType: "supplier",
      date: new Date().toISOString()
    }, db);

    save(db, shouldSave);

    return {
      success: true,
      amount: amount,
      remainingCredit: getSupplierCredit(supplierId, db)
    };

  }

  // =========================================
  // دخل آخر
  // =========================================

  function addOtherIncome(amount, description, db) {

    return addMovement({
      type: "other_income",
      direction: "in",
      amount: amount,
      description: description || "دخل آخر"
    }, db);

  }

  // =========================================
  // سجل الحركات النقدية
  // =========================================

  function getCashHistory(db) {

    db = getDB(db);

    return db.cashTransactions.slice().sort(function (a, b) {

      return new Date(b.date) - new Date(a.date);

    });

  }

  // =========================================
  // تقرير الخزنة
  // =========================================

  function getCashReport(db) {

    db = getDB(db);

    let totalIn = 0;
    let totalOut = 0;

    db.cashTransactions.forEach(function (item) {

      if (item.direction === "in") {
        totalIn += number(item.amount);
      } else if (item.direction === "out") {
        totalOut += number(item.amount);
      }

    });

    return {
      openingBalance: round(db.openingBalances.cash),
      totalIn: round(totalIn),
      totalOut: round(totalOut),
      currentBalance: getBalance(db)
    };

  }

  // =========================================
  // واجهة المحرك
  // =========================================

  window.Sahaba.cash = {

    getBalance: getBalance,

    addMovement: addMovement,

    addCapital: addCapital,

    addPersonalWithdrawal: addPersonalWithdrawal,

    addExpense: addExpense,

    getCustomerDebt: getCustomerDebt,

    collectFromCustomer: collectFromCustomer,

    getCustomerCredit: getCustomerCredit,

    addCustomerCredit: addCustomerCredit,

    refundCustomerCredit: refundCustomerCredit,

    getSupplierDebt: getSupplierDebt,

    paySupplier: paySupplier,

    getSupplierCredit: getSupplierCredit,

    addSupplierCredit: addSupplierCredit,

    receiveSupplierCredit: receiveSupplierCredit,

    addOtherIncome: addOtherIncome,

    getCashHistory: getCashHistory,

    getCashReport: getCashReport

  };

})();
