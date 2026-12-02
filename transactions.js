
"use strict";

/* =========================================
   SAHABA V4
   Transactions Engine
   Sales - Purchases - Returns
   Customer & Supplier Credit Integration
   ========================================= */

window.Sahaba = window.Sahaba || {};

(function () {

  const inventory = window.Sahaba.inventory;
  const cash = window.Sahaba.cash;
  const database = window.Sahaba.database;

  if (!inventory || !cash || !database) {
    throw new Error("محركات SAHABA المطلوبة غير محملة.");
  }

  // =========================================
  // أدوات مساعدة
  // =========================================

  function getDB() {
    return database.load();
  }

  function save(db) {
    database.save(db);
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

  function validateAmount(value, label) {

    const amount = round(value);

    if (amount < 0) {
      throw new Error((label || "المبلغ") + " لا يمكن أن يكون سالبًا.");
    }

    return amount;

  }

  // =========================================
  // تجهيز عناصر الفاتورة
  // =========================================

  function normalizeItems(items) {

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("يجب إضافة منتج واحد على الأقل.");
    }

    return items.map(function (item) {

      if (!item || !item.productId) {
        throw new Error("يوجد منتج غير محدد.");
      }

      const quantity = number(item.quantity);
      const price = number(item.price);

      if (quantity <= 0) {
        throw new Error("كمية المنتج يجب أن تكون أكبر من صفر.");
      }

      if (price < 0) {
        throw new Error("سعر المنتج غير صحيح.");
      }

      return {
        productId: item.productId,
        quantity: quantity,
        price: round(price)
      };

    });

  }

  // =========================================
  // فحص الكميات المجمعة
  // =========================================

  function validateAvailableStock(items, db) {

    const quantities = {};

    items.forEach(function (item) {

      quantities[item.productId] =
        number(quantities[item.productId]) +
        number(item.quantity);

    });

    Object.keys(quantities).forEach(function (productId) {

      const product = db.products.find(function (item) {
        return item.id === productId;
      });

      if (!product) {
        throw new Error("أحد المنتجات غير موجود.");
      }

      if (number(product.stock) < quantities[productId]) {
        throw new Error(
          "المخزون غير كافٍ للمنتج: " + product.name
        );
      }

    });

  }

  // =========================================
  // إضافة عميل أو مورد
  // =========================================

  function addPerson(type, data) {

    const db = getDB();

    if (!data || !data.name || !String(data.name).trim()) {
      throw new Error("يجب إدخال الاسم.");
    }

    const collection = type === "customer"
      ? db.customers
      : type === "supplier"
        ? db.suppliers
        : null;

    if (!collection) {
      throw new Error("نوع السجل غير صحيح.");
    }

    const name = String(data.name).trim();

    const duplicate = collection.some(function (item) {
      return String(item.name).trim().toLowerCase() ===
        name.toLowerCase();
    });

    if (duplicate) {
      throw new Error("هذا الاسم مسجل بالفعل.");
    }

    const person = {
      id: createId(type === "customer" ? "CUS" : "SUP"),
      name: name,
      phone: data.phone || "",
      address: data.address || "",
      openingBalance: validateAmount(
        data.openingBalance || 0,
        "الرصيد الافتتاحي"
      ),
      notes: data.notes || "",
      createdAt: new Date().toISOString()
    };

    collection.push(person);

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
  // تسجيل فاتورة بيع
  // =========================================

  function addSale(data) {

    const db = getDB();

    const items = normalizeItems(data.items);

    validateAvailableStock(items, db);

    const customer = data.customerId
      ? db.customers.find(function (item) {
          return item.id === data.customerId;
        })
      : null;

    if (data.customerId && !customer) {
      throw new Error("العميل غير موجود.");
    }

    const total = round(
      items.reduce(function (sum, item) {
        return sum + item.quantity * item.price;
      }, 0)
    );

    const paid = validateAmount(data.paid || 0, "المدفوع");

    if (paid > total) {
      throw new Error("المبلغ المدفوع أكبر من قيمة الفاتورة.");
    }

    const saleItems = [];
    let costTotal = 0;

    // فحص المخزون تم بالكامل قبل بدء الخصم
    items.forEach(function (item) {

      const product = db.products.find(function (p) {
        return p.id === item.productId;
      });

      const unitCost = number(product.averageCost);

      saleItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        price: item.price,
        unitCost: unitCost,
        total: round(item.quantity * item.price),
        costTotal: round(item.quantity * unitCost)
      });

    });

    saleItems.forEach(function (item) {

      const result = inventory.removeStock(
        item.productId,
        item.quantity,
        db
      );

      item.unitCost = number(result.unitCost);
      item.costTotal = round(result.costTotal);

      costTotal += item.costTotal;

    });

    costTotal = round(costTotal);

    const sale = {
      id: createId("SALE"),
      invoiceNumber: "S-" + Date.now(),

      customerId: customer ? customer.id : null,
      customerName: customer ? customer.name : "عميل نقدي",

      items: saleItems,

      total: total,
      paid: paid,
      remaining: round(total - paid),

      costTotal: costTotal,
      profit: round(total - costTotal),

      paymentMethod: data.paymentMethod || "cash",
      notes: data.notes || "",

      date: data.date || new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    db.sales.push(sale);

    if (paid > 0) {

      cash.addMovement({
        type: "sale_payment",
        direction: "in",
        amount: paid,
        description: "دفعة فاتورة بيع " + sale.invoiceNumber,
        referenceId: sale.id,
        referenceType: "sale",
        date: sale.date
      }, db);

    }

    save(db);

    return sale;

  }

  // =========================================
  // تسجيل فاتورة شراء
  // =========================================

  function addPurchase(data) {

    const db = getDB();

    const supplier = db.suppliers.find(function (item) {
      return item.id === data.supplierId;
    });

    if (!supplier) {
      throw new Error("يجب اختيار مورد صحيح.");
    }

    const items = normalizeItems(data.items);

    const total = round(
      items.reduce(function (sum, item) {
        return sum + item.quantity * item.price;
      }, 0)
    );

    const paid = validateAmount(data.paid || 0, "المدفوع");

    if (paid > total) {
      throw new Error("المبلغ المدفوع أكبر من قيمة الفاتورة.");
    }

    if (cash.getBalance(db) < paid) {
      throw new Error("رصيد الخزنة غير كافٍ لإتمام الشراء.");
    }

    const purchaseItems = [];

    items.forEach(function (item) {

      const product = db.products.find(function (p) {
        return p.id === item.productId;
      });

      if (!product) {
        throw new Error("أحد المنتجات غير موجود.");
      }

      purchaseItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        price: item.price,
        total: round(item.quantity * item.price)
      });

    });

    const purchase = {
      id: createId("PUR"),
      invoiceNumber: "P-" + Date.now(),

      supplierId: supplier.id,
      supplierName: supplier.name,

      items: purchaseItems,

      total: total,
      paid: paid,
      remaining: round(total - paid),

      paymentMethod: data.paymentMethod || "cash",
      notes: data.notes || "",

      date: data.date || new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    purchaseItems.forEach(function (item) {

      inventory.addStock(
        item.productId,
        item.quantity,
        item.price,
        db
      );

    });

    db.purchases.push(purchase);

    if (paid > 0) {

      cash.addMovement({
        type: "purchase_payment",
        direction: "out",
        amount: paid,
        description: "دفعة فاتورة شراء " + purchase.invoiceNumber,
        referenceId: purchase.id,
        referenceType: "purchase",
        date: purchase.date
      }, db);

    }

    save(db);

    return purchase;

  }

  // =========================================
  // مرتجع مبيعات
  // =========================================

  function addSalesReturn(data) {

    const db = getDB();

    const sale = db.sales.find(function (item) {
      return item.id === data.saleId;
    });

    if (!sale) {
      throw new Error("فاتورة البيع غير موجودة.");
    }

    const product = db.products.find(function (item) {
      return item.id === data.productId;
    });

    if (!product) {
      throw new Error("المنتج غير موجود.");
    }

    const originalItem = sale.items.find(function (item) {
      return item.productId === data.productId;
    });

    if (!originalItem) {
      throw new Error("المنتج غير موجود داخل الفاتورة.");
    }

    const quantity = number(data.quantity);

    if (quantity <= 0) {
      throw new Error("كمية المرتجع غير صحيحة.");
    }

    const alreadyReturned = db.salesReturns
      .filter(function (item) {
        return (
          item.saleId === sale.id &&
          item.productId === product.id
        );
      })
      .reduce(function (sum, item) {
        return sum + number(item.quantity);
      }, 0);

    const remainingQuantity = round(
      number(originalItem.quantity) - alreadyReturned
    );

    if (quantity > remainingQuantity) {
      throw new Error("الكمية المرتجعة أكبر من الكمية المباعة المتبقية.");
    }

    const price = number(originalItem.price);
    const unitCost = number(originalItem.unitCost);

    const total = round(quantity * price);
    const costTotal = round(quantity * unitCost);

    const customerId = sale.customerId || null;

    // الدين قبل تسجيل المرتجع
    const debtBeforeReturn = customerId
      ? cash.getCustomerDebt(customerId, db)
      : 0;

    // إضافة الكمية للمخزون
    inventory.returnFromCustomer(
      product.id,
      quantity,
      unitCost,
      db
    );

    const salesReturn = {
      id: createId("SR"),
      saleId: sale.id,

      customerId: customerId,
      customerName: sale.customerName,

      productId: product.id,
      productName: product.name,

      quantity: quantity,
      price: price,
      total: total,
      costTotal: costTotal,

      date: data.date || new Date().toISOString(),
      notes: data.notes || "",

      createdAt: new Date().toISOString()
    };

    db.salesReturns.push(salesReturn);

    // إذا تجاوز المرتجع دين العميل، يتحول الفرق لرصيد دائن
    if (customerId) {

      const excessCredit = round(
        Math.max(0, total - debtBeforeReturn)
      );

      if (excessCredit > 0) {

        cash.addCustomerCredit(
          customerId,
          excessCredit,
          salesReturn.id,
          db
        );

      }

    }

    save(db);

    return salesReturn;

  }

  // =========================================
  // مرتجع مشتريات
  // =========================================

  function addPurchaseReturn(data) {

    const db = getDB();

    const purchase = db.purchases.find(function (item) {
      return item.id === data.purchaseId;
    });

    if (!purchase) {
      throw new Error("فاتورة الشراء غير موجودة.");
    }

    const product = db.products.find(function (item) {
      return item.id === data.productId;
    });

    if (!product) {
      throw new Error("المنتج غير موجود.");
    }

    const supplier = db.suppliers.find(function (item) {
      return item.id === purchase.supplierId;
    });

    if (!supplier) {
      throw new Error("المورد المرتبط بالفاتورة غير موجود.");
    }

    const originalItem = purchase.items.find(function (item) {
      return item.productId === data.productId;
    });

    if (!originalItem) {
      throw new Error("المنتج غير موجود داخل فاتورة الشراء.");
    }

    const quantity = number(data.quantity);

    if (quantity <= 0) {
      throw new Error("كمية المرتجع غير صحيحة.");
    }

    const alreadyReturned = db.purchaseReturns
      .filter(function (item) {
        return (
          item.purchaseId === purchase.id &&
          item.productId === product.id
        );
      })
      .reduce(function (sum, item) {
        return sum + number(item.quantity);
      }, 0);

    const remainingQuantity = round(
      number(originalItem.quantity) - alreadyReturned
    );

    if (quantity > remainingQuantity) {
      throw new Error("الكمية المرتجعة أكبر من الكمية المشتراة المتبقية.");
    }

    if (number(product.stock) < quantity) {
      throw new Error("المخزون الحالي لا يكفي لإرجاع هذه الكمية.");
    }

    const price = number(originalItem.price);
    const total = round(quantity * price);

    // الدين قبل تسجيل المرتجع
    const debtBeforeReturn = cash.getSupplierDebt(
      supplier.id,
      db
    );

    // خصم الكمية من المخزون
    const costTotal = round(
      quantity * number(product.averageCost)
    );

    inventory.returnToSupplier(
      product.id,
      quantity,
      db
    );

    const purchaseReturn = {
      id: createId("PR"),
      purchaseId: purchase.id,

      supplierId: supplier.id,
      supplierName: supplier.name,

      productId: product.id,
      productName: product.name,

      quantity: quantity,
      price: price,
      total: total,
      costTotal: costTotal,

      date: data.date || new Date().toISOString(),
      notes: data.notes || "",

      createdAt: new Date().toISOString()
    };

    db.purchaseReturns.push(purchaseReturn);

    // إذا تجاوز المرتجع دين المورد، يسجل الفرق رصيدًا لنا عنده
    const excessCredit = round(
      Math.max(0, total - debtBeforeReturn)
    );

    if (excessCredit > 0) {

      cash.addSupplierCredit(
        supplier.id,
        excessCredit,
        purchaseReturn.id,
        db
      );

    }

    save(db);

    return purchaseReturn;

  }

  // =========================================
  // واجهة محرك العمليات
  // =========================================

  window.Sahaba.transactions = {

    addPerson: addPerson,

    addCustomer: addCustomer,

    addSupplier: addSupplier,

    addSale: addSale,

    addPurchase: addPurchase,

    addSalesReturn: addSalesReturn,

    addPurchaseReturn: addPurchaseReturn

  };

})();
