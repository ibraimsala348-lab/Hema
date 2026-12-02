
"use strict";

/* =========================================
   SAHABA V4
   Database Engine
   Safe Migration V3 -> V4
   ========================================= */

window.Sahaba = window.Sahaba || {};

(function () {

  const DB_KEY = "SAHABA_V3_DATABASE";
  const DB_VERSION = 4;

  // =========================================
  // إنشاء قاعدة بيانات جديدة
  // =========================================

  function createDatabase() {

    return {
      version: DB_VERSION,

      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),

      products: [],
      customers: [],
      suppliers: [],

      sales: [],
      purchases: [],

      salesReturns: [],
      purchaseReturns: [],

      expenses: [],
      collections: [],

      cashTransactions: [],

      inventoryAdjustments: [],

      // أرصدة العملاء الدائنة
      customerCredits: [],

      // أرصدة الموردين الدائنة
      supplierCredits: [],

      openingBalances: {
        cash: 0,
        capital: 0,
        customers: 0,
        suppliers: 0,
        inventory: 0
      },

      settings: {
        businessName: "SAHABA",
        currency: "EGP",
        language: "ar",
        theme: "dark",
        lowStockLimit: 5
      }
    };

  }

  // =========================================
  // أدوات التحقق
  // =========================================

  function isObject(value) {

    return (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value)
    );

  }

  function ensureArray(db, key) {

    if (!Array.isArray(db[key])) {
      db[key] = [];
    }

  }

  function ensureNumber(object, key) {

    const value = Number(object[key]);

    if (!Number.isFinite(value) || value < 0) {
      object[key] = 0;
    } else {
      object[key] = value;
    }

  }

  // =========================================
  // التحقق من قاعدة البيانات
  // =========================================

  function validateDatabase(db) {

    if (!isObject(db)) {
      throw new Error("قاعدة البيانات غير صالحة.");
    }

    const requiredArrays = [
      "products",
      "customers",
      "suppliers",
      "sales",
      "purchases",
      "salesReturns",
      "purchaseReturns",
      "expenses",
      "collections",
      "cashTransactions",
      "inventoryAdjustments",
      "customerCredits",
      "supplierCredits"
    ];

    requiredArrays.forEach(function (key) {

      if (!Array.isArray(db[key])) {
        throw new Error(
          "بيانات غير صالحة داخل: " + key
        );
      }

    });

    if (!isObject(db.openingBalances)) {
      throw new Error("الأرصدة الافتتاحية غير صالحة.");
    }

    if (!isObject(db.settings)) {
      throw new Error("إعدادات البرنامج غير صالحة.");
    }

    const balanceKeys = [
      "cash",
      "capital",
      "customers",
      "suppliers",
      "inventory"
    ];

    balanceKeys.forEach(function (key) {
      ensureNumber(db.openingBalances, key);
    });

    return true;

  }

  // =========================================
  // ترقية قاعدة البيانات
  // =========================================

  function migrateDatabase(oldDB) {

    if (!isObject(oldDB)) {
      throw new Error("لا يمكن ترقية قاعدة البيانات.");
    }

    const version = Number(oldDB.version || 3);

    if (version > DB_VERSION) {
      throw new Error(
        "قاعدة البيانات أحدث من إصدار البرنامج الحالي."
      );
    }

    if (version < 3) {
      throw new Error(
        "إصدار قاعدة البيانات قديم وغير مدعوم."
      );
    }

    // نسخة مستقلة حتى لا نعدل البيانات الأصلية أثناء الفحص
    const db = JSON.parse(JSON.stringify(oldDB));

    // ضمان وجود جميع المصفوفات القديمة
    [
      "products",
      "customers",
      "suppliers",
      "sales",
      "purchases",
      "salesReturns",
      "purchaseReturns",
      "expenses",
      "collections",
      "cashTransactions",
      "inventoryAdjustments"
    ].forEach(function (key) {
      ensureArray(db, key);
    });

    // إضافة سجلات الأرصدة الدائنة
    ensureArray(db, "customerCredits");
    ensureArray(db, "supplierCredits");

    // ضمان وجود الأرصدة الافتتاحية
    if (!isObject(db.openingBalances)) {
      db.openingBalances = {};
    }

    const balanceDefaults = {
      cash: 0,
      capital: 0,
      customers: 0,
      suppliers: 0,
      inventory: 0
    };

    Object.keys(balanceDefaults).forEach(function (key) {

      if (
        db.openingBalances[key] === undefined ||
        db.openingBalances[key] === null
      ) {
        db.openingBalances[key] = balanceDefaults[key];
      }

    });

    // ضمان وجود الإعدادات
    if (!isObject(db.settings)) {
      db.settings = {};
    }

    const settingsDefaults = {
      businessName: "SAHABA",
      currency: "EGP",
      language: "ar",
      theme: "dark",
      lowStockLimit: 5
    };

    Object.keys(settingsDefaults).forEach(function (key) {

      if (db.settings[key] === undefined) {
        db.settings[key] = settingsDefaults[key];
      }

    });

    // تحديث الإصدار بعد اكتمال الترقية
    db.version = DB_VERSION;
    db.updatedAt = new Date().toISOString();

    validateDatabase(db);

    return db;

  }

  // =========================================
  // تحميل قاعدة البيانات
  // =========================================

  function loadDatabase() {

    try {

      const raw = localStorage.getItem(DB_KEY);

      if (!raw) {

        const freshDB = createDatabase();

        saveDatabase(freshDB);

        return freshDB;

      }

      let db;

      try {
        db = JSON.parse(raw);
      } catch (error) {
        throw new Error(
          "تعذر قراءة قاعدة البيانات المحفوظة."
        );
      }

      const version = Number(db.version || 3);

      if (version < DB_VERSION) {

        const migratedDB = migrateDatabase(db);

        // لا نحفظ الترقية إلا بعد نجاح التحقق
        saveDatabase(migratedDB);

        return migratedDB;

      }

      if (version > DB_VERSION) {
        throw new Error(
          "إصدار قاعدة البيانات أحدث من البرنامج."
        );
      }

      validateDatabase(db);

      return db;

    } catch (error) {

      console.error("Database load error:", error);

      throw error;

    }

  }

  // =========================================
  // حفظ قاعدة البيانات
  // =========================================

  function saveDatabase(db) {

    if (!isObject(db)) {
      throw new Error("لا يمكن حفظ بيانات غير صالحة.");
    }

    validateDatabase(db);

    db.version = DB_VERSION;
    db.updatedAt = new Date().toISOString();

    const content = JSON.stringify(db);

    try {

      localStorage.setItem(DB_KEY, content);

    } catch (error) {

      console.error("Database save error:", error);

      throw new Error(
        "تعذر حفظ البيانات. قد تكون مساحة التخزين ممتلئة."
      );

    }

    return true;

  }

  // =========================================
  // تصدير البيانات
  // =========================================

  function exportDatabase() {

    const db = loadDatabase();

    return JSON.stringify(db, null, 2);

  }

  // =========================================
  // استيراد البيانات
  // =========================================

  function importDatabase(data) {

    if (!isObject(data)) {
      throw new Error("ملف البيانات غير صالح.");
    }

    const importedDB = migrateDatabase(data);

    saveDatabase(importedDB);

    return true;

  }

  // =========================================
  // إعادة ضبط قاعدة البيانات
  // لا تستخدم إلا بطلب صريح
  // =========================================

  function resetDatabase() {

    const freshDB = createDatabase();

    saveDatabase(freshDB);

    return freshDB;

  }

  // =========================================
  // فحص مساحة التخزين
  // =========================================

  function checkStorage() {

    try {

      const testKey = DB_KEY + "_TEST";

      localStorage.setItem(testKey, "test");
      localStorage.removeItem(testKey);

      return {
        available: true,
        message: "التخزين متاح."
      };

    } catch (error) {

      return {
        available: false,
        message: "مساحة التخزين غير متاحة."
      };

    }

  }

  // =========================================
  // واجهة قاعدة البيانات
  // =========================================

  window.Sahaba.database = {

    key: DB_KEY,

    version: DB_VERSION,

    create: createDatabase,

    validate: validateDatabase,

    migrate: migrateDatabase,

    load: loadDatabase,

    save: saveDatabase,

    export: exportDatabase,

    import: importDatabase,

    reset: resetDatabase,

    checkStorage: checkStorage

  };

})();
