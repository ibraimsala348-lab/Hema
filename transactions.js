
"use strict";

/* =========================================
   SAHABA V3
   Transactions Engine
   Sales - Purchases - Returns
   Cash Integration
   ========================================= */

window.Sahaba = window.Sahaba || {};

(function () {

  const H = window.Sahaba.helpers;
  const I = window.Sahaba.inventory;

  if (!H || !I) {
    throw new Error("تعذر تحميل أدوات العمليات والمخزون");
  }

  function getDB() {
    return window.Sahaba.database.load();
  }

  function save(db) {
    window.Sahaba.database.save(db);
  }

  function round(value) {
    return H.roundMoney(value);
  }

  function getPerson(db, type, id) {
    const list = type === "customer"
      ? db.customers
      : db.suppliers;

    if (!id) return null;

    const person = H.findById(list, id);

    if (!person) {
      throw new Error("العميل أو المورد غير موجود");
    }

    return person;
  }

  function normalizeItems(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("أضف منتجًا واحدًا على الأقل");
    }

    return items.map(function (item) {
      return {
        productId: H.validText(item.productId, "المنتج"),
        quantity: H.positiveNumber(item.quantity, "الكمية"),
        price: H.validNumber(item.price, "السعر")
      };
    });
  }

  function calculateTotal(items) {
    return round(items.reduce(function (sum, item) {
      return sum + item.quantity * item.price;
    }, 0));
  }

  // تسجيل حركة نقدية مرتبطة بالفاتورة
  function addCashMovement(db, data) {
    const cash = window.Sahaba.cash;

    if (!cash || typeof cash.addMovement !== "function") {
      throw new Error("وحدة الخزينة غير متاحة");
    }

    if (data.amount <= 0) return;

    cash.addMovement(data, db);
  }

  // إضافة عميل أو مورد
  function addPerson(type, data) {
    const db = getDB();

    const list = type === "customer"
      ? db.customers
      : db.suppliers;

    const name = H.validText(data.name, "الاسم");

    const person = {
      id: H.createId(type === "customer" ? "CUS" : "SUP"),
      name,
      phone: String(data.phone || "").trim(),
      address: String(data.address || "").trim(),
      notes: String(data.notes || "").trim(),
      openingBalance: H.validNumber(
        data.openingBalance || 0,
        "الرصيد الافتتاحي"
      ),
      createdAt: H.currentDateTime()
    };

    list.push(person);
    save(db);

    return person;
  }

  function addCustomer(data) {
    return addPerson("customer", data);
  }

  function addSupplier(data) {
    return addPerson("supplier", data);
  }

  // =========================================
  // تسجيل عملية بيع
  // =========================================

  function addSale(data) {
    const db = getDB();
    const items = normalizeItems(data.items);

    const customer = data.customerId
      ? getPerson(db, "customer", data.customerId)
      : null;

    const paid = H.validNumber(data.paid || 0, "المدفوع");

    const saleItems = [];
    let total = 0;
    let costTotal = 0;

    // التحقق قبل تعديل المخزون
    items.forEach(function (item) {
      const product = H.findById(db.products, item.productId);

      if (!product) {
        throw new Error("يوجد منتج غير موجود");
      }

      if (item.quantity > H.validNumber(product.stock || 0)) {
        throw new Error("المخزون غير كافٍ للمنتج: " + product.name);
      }

      const lineTotal = round(item.quantity * item.price);
      const unitCost = H.validNumber(product.averageCost || 0);

      total += lineTotal;
      costTotal += item.quantity * unitCost;

      saleItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        price: item.price,
        unitCost,
        total: lineTotal,
        costTotal: round(item.quantity * unitCost)
      });
    });

    total = round(total);
    costTotal = round(costTotal);

    if (paid > total) {
      throw new Error("المبلغ المدفوع أكبر من إجمالي الفاتورة");
    }

    const sale = {
      id: H.createId("SAL"),
      invoiceNumber: "SAL-" + Date.now(),
      customerId: customer ? customer.id : null,
      customerName: customer ? customer.name : "عميل نقدي",
      items: saleItems,
      total,
      paid,
      remaining: round(total - paid),
      costTotal,
      profit: round(total - costTotal),
      paymentMethod: data.paymentMethod || "cash",
      notes: String(data.notes || ""),
      date: data.date || H.currentDateTime(),
      createdAt: H.currentDateTime()
    };

    // تعديل المخزون
    saleItems.forEach(function (item) {
      I.removeStock(item.productId, item.quantity, db);
    });

    db.sales.push(sale);

    // تسجيل المبلغ المدفوع في الخزينة
    addCashMovement(db, {
      type: "sale_payment",
      direction: "in",
      amount: paid,
      description: "تحصيل فاتورة بيع " + sale.invoiceNumber,
      referenceId: sale.id,
      referenceType: "sale",
      date: sale.date
    });

    save(db);

    return sale;
  }

  // =========================================
  // تسجيل عملية شراء
  // =========================================

  function addPurchase(data) {
    const db = getDB();
    const items = normalizeItems(data.items);

    if (!data.supplierId) {
      throw new Error("اختر المورد");
    }

    const supplier = getPerson(
      db,
      "supplier",
      data.supplierId
    );

    const paid = H.validNumber(data.paid || 0, "المدفوع");

    const purchaseItems = [];
    let total = 0;

    items.forEach(function (item) {
      const product = H.findById(db.products, item.productId);

      if (!product) {
        throw new Error("يوجد منتج غير موجود");
      }

      const lineTotal = round(item.quantity * item.price);

      total += lineTotal;

      purchaseItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        price: item.price,
        total: lineTotal
      });
    });

    total = round(total);

    if (paid > total) {
      throw new Error("المدفوع أكبر من إجمالي الفاتورة");
    }

    // التأكد من كفاية السيولة قبل تسجيل الشراء
    if (paid > 0) {
      const cash = window.Sahaba.cash;

      if (!cash || typeof cash.getBalance !== "function") {
        throw new Error("تعذر التحقق من رصيد الخزينة");
      }

      const balance = cash.getBalance(db);

      if (paid > balance) {
        throw new Error("رصيد الخزينة غير كافٍ لسداد المبلغ");
      }
    }

    const purchase = {
      id: H.createId("PUR"),
      invoiceNumber: "PUR-" + Date.now(),
      supplierId: supplier.id,
      supplierName: supplier.name,
      items: purchaseItems,
      total,
      paid,
      remaining: round(total - paid),
      paymentMethod: data.paymentMethod || "cash",
      notes: String(data.notes || ""),
      date: data.date || H.currentDateTime(),
      createdAt: H.currentDateTime()
    };

    // إضافة المخزون
    purchaseItems.forEach(function (item) {
      I.addStock(
        item.productId,
        item.quantity,
        item.price,
        db
      );
    });

    db.purchases.push(purchase);

    // تسجيل المبلغ المدفوع في الخزينة
    addCashMovement(db, {
      type: "purchase_payment",
      direction: "out",
      amount: paid,
      description: "سداد فاتورة شراء " + purchase.invoiceNumber,
      referenceId: purchase.id,
      referenceType: "purchase",
      date: purchase.date
    });

    save(db);

    return purchase;
  }

  // =========================================
  // مرتجع مبيعات
  // =========================================

  function addSalesReturn(data) {
    const db = getDB();

    const sale = H.findById(db.sales, data.saleId);

    if (!sale) {
      throw new Error("فاتورة البيع غير موجودة");
    }

    const product = H.findById(db.products, data.productId);

    if (!product) {
      throw new Error("المنتج غير موجود");
    }

    const originalItem = sale.items.find(function (item) {
      return item.productId === data.productId;
    });

    if (!originalItem) {
      throw new Error("المنتج غير موجود في الفاتورة");
    }

    const qty = H.positiveNumber(data.quantity, "كمية المرتجع");

    const alreadyReturned = db.salesReturns
      .filter(function (item) {
        return item.saleId === sale.id &&
          item.productId === product.id;
      })
      .reduce(function (sum, item) {
        return sum + H.validNumber(item.quantity || 0);
      }, 0);

    if (alreadyReturned + qty > originalItem.quantity) {
      throw new Error("كمية المرتجع أكبر من الكمية المباعة المتبقية");
    }

    const total = round(qty * originalItem.price);
    const costTotal = round(qty * originalItem.unitCost);

    I.returnFromCustomer(
      product.id,
      qty,
      originalItem.unitCost,
      db
    );

    const returned = {
      id: H.createId("SRT"),
      saleId: sale.id,
      productId: product.id,
      productName: product.name,
      quantity: qty,
      price: originalItem.price,
      total,
      costTotal,
      date: H.currentDateTime(),
      notes: String(data.notes || "")
    };

    db.salesReturns.push(returned);

    save(db);

    return returned;
  }

  // =========================================
  // مرتجع مشتريات
  // =========================================

  function addPurchaseReturn(data) {
    const db = getDB();

    const purchase = H.findById(db.purchases, data.purchaseId);

    if (!purchase) {
      throw new Error("فاتورة الشراء غير موجودة");
    }

    const product = H.findById(db.products, data.productId);

    if (!product) {
      throw new Error("المنتج غير موجود");
    }

    const originalItem = purchase.items.find(function (item) {
      return item.productId === data.productId;
    });

    if (!originalItem) {
      throw new Error("المنتج غير موجود في الفاتورة");
    }

    const qty = H.positiveNumber(data.quantity, "كمية المرتجع");

    const alreadyReturned = db.purchaseReturns
      .filter(function (item) {
        return item.purchaseId === purchase.id &&
          item.productId === product.id;
      })
      .reduce(function (sum, item) {
        return sum + H.validNumber(item.quantity || 0);
      }, 0);

    if (alreadyReturned + qty > originalItem.quantity) {
      throw new Error("كمية المرتجع أكبر من الكمية المشتراة المتبقية");
    }

    const total = round(qty * originalItem.price);

    const result = I.returnToSupplier(
      product.id,
      qty,
      db
    );

    const returned = {
      id: H.createId("PRT"),
      purchaseId: purchase.id,
      productId: product.id,
      productName: product.name,
      quantity: qty,
      price: originalItem.price,
      total,
      costTotal: result.totalCost,
      date: H.currentDateTime(),
      notes: String(data.notes || "")
    };

    db.purchaseReturns.push(returned);

    save(db);

    return returned;
  }

  // إتاحة العمليات
  window.Sahaba.transactions = {
    addCustomer,
    addSupplier,
    addSale,
    addPurchase,
    addSalesReturn,
    addPurchaseReturn
  };

})();
