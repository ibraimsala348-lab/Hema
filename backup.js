
"use strict";

/* =========================================
   SAHABA V4
   Backup & Restore Module
   V3 + V4 Compatibility
   ========================================= */

(function () {

  window.Sahaba = window.Sahaba || {};

  const database = window.Sahaba.database;

  const BACKUP_VERSION = 4;
  const MAX_FILE_SIZE = 10 * 1024 * 1024;

  // =========================================
  // إنشاء نسخة احتياطية
  // =========================================

  function exportBackup() {

    try {

      if (!database || typeof database.load !== "function") {
        throw new Error("قاعدة البيانات غير متاحة.");
      }

      const db = database.load();

      const backup = {
        app: "SAHABA",
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        data: db
      };

      const content = JSON.stringify(backup, null, 2);

      const blob = new Blob(
        [content],
        { type: "application/json;charset=utf-8" }
      );

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      const date = new Date().toISOString().slice(0, 10);

      link.href = url;
      link.download = "SAHABA-Backup-" + date + ".json";

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);

      return {
        success: true,
        message: "تم إنشاء النسخة الاحتياطية بنجاح."
      };

    } catch (error) {

      console.error("Backup export error:", error);

      return {
        success: false,
        message: error.message ||
          "تعذر إنشاء النسخة الاحتياطية."
      };

    }

  }

  // =========================================
  // التحقق من النسخة الاحتياطية
  // =========================================

  function validateBackup(backup) {

    if (
      !backup ||
      typeof backup !== "object" ||
      Array.isArray(backup)
    ) {
      throw new Error("ملف النسخة الاحتياطية غير صالح.");
    }

    if (backup.app !== "SAHABA") {
      throw new Error("الملف لا يخص برنامج SAHABA.");
    }

    const backupVersion = Number(backup.version);

    if (
      !Number.isInteger(backupVersion) ||
      backupVersion < 3 ||
      backupVersion > BACKUP_VERSION
    ) {
      throw new Error("إصدار النسخة الاحتياطية غير مدعوم.");
    }

    const data = backup.data;

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data)
    ) {
      throw new Error("بيانات النسخة الاحتياطية غير موجودة.");
    }

    const dataVersion = Number(data.version || backupVersion);

    if (
      dataVersion < 3 ||
      dataVersion > BACKUP_VERSION
    ) {
      throw new Error("إصدار قاعدة البيانات غير متوافق.");
    }

    if (
      backupVersion !== dataVersion &&
      !(backupVersion === 3 && dataVersion === 4)
    ) {
      throw new Error("يوجد تعارض بين إصدار النسخة والبيانات.");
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
      "inventoryAdjustments"
    ];

    requiredArrays.forEach(function (key) {

      if (!Array.isArray(data[key])) {
        throw new Error("بيانات غير صحيحة داخل: " + key);
      }

      data[key].forEach(function (item) {

        if (
          !item ||
          typeof item !== "object" ||
          Array.isArray(item)
        ) {
          throw new Error(
            "يوجد سجل غير صالح داخل: " + key
          );
        }

      });

    });

    // حقول V4
    if (dataVersion >= 4) {

      ["customerCredits", "supplierCredits"].forEach(function (key) {

        if (!Array.isArray(data[key])) {
          throw new Error("بيانات غير صحيحة داخل: " + key);
        }

      });

    }

    const balances = data.openingBalances;

    if (
      !balances ||
      typeof balances !== "object" ||
      Array.isArray(balances)
    ) {
      throw new Error("الأرصدة الافتتاحية غير صحيحة.");
    }

    [
      "cash",
      "capital",
      "customers",
      "suppliers",
      "inventory"
    ].forEach(function (key) {

      const value = Number(balances[key]);

      if (!Number.isFinite(value) || value < 0) {
        throw new Error(
          "قيمة الرصيد الافتتاحي غير صحيحة: " + key
        );
      }

    });

    if (
      !data.settings ||
      typeof data.settings !== "object" ||
      Array.isArray(data.settings)
    ) {
      throw new Error("إعدادات النسخة الاحتياطية غير صحيحة.");
    }

    // فحص إضافي باستخدام محرك قاعدة البيانات
    if (
      !database ||
      typeof database.migrate !== "function"
    ) {
      throw new Error("محرك ترقية قاعدة البيانات غير متاح.");
    }

    database.migrate(data);

    return true;

  }

  // =========================================
  // استيراد نسخة احتياطية
  // =========================================

  async function importBackup(file) {

    try {

      if (!file) {
        throw new Error("لم يتم اختيار ملف.");
      }

      if (file.size > MAX_FILE_SIZE) {
        throw new Error("حجم الملف أكبر من 10 ميجابايت.");
      }

      const content = await file.text();

      let backup;

      try {
        backup = JSON.parse(content);
      } catch (error) {
        throw new Error("الملف ليس بصيغة JSON صحيحة.");
      }

      // التحقق والترقية قبل لمس البيانات الحالية
      validateBackup(backup);

      const confirmed = window.confirm(
        "تحذير مهم:\n\n" +
        "استعادة النسخة الاحتياطية ستستبدل البيانات الحالية.\n\n" +
        "تأكد من الاحتفاظ بنسخة من بياناتك الحالية.\n\n" +
        "هل تريد الاستمرار؟"
      );

      if (!confirmed) {

        return {
          success: false,
          message: "تم إلغاء الاستعادة."
        };

      }

      const restoredDB = database.migrate(backup.data);

      database.save(restoredDB);

      window.dispatchEvent(
        new CustomEvent("sahaba:database-restored")
      );

      return {
        success: true,
        message: "تمت استعادة النسخة الاحتياطية بنجاح."
      };

    } catch (error) {

      console.error("Backup import error:", error);

      return {
        success: false,
        message: error.message ||
          "تعذرت استعادة النسخة الاحتياطية."
      };

    }

  }

  // =========================================
  // اختيار ملف النسخة
  // =========================================

  function createFileInput() {

    const input = document.createElement("input");

    input.type = "file";
    input.accept = ".json,application/json";
    input.style.display = "none";

    document.body.appendChild(input);

    return input;

  }

  // =========================================
  // فتح نافذة اختيار الملف
  // =========================================

  function chooseBackupFile() {

    return new Promise(function (resolve) {

      const input = createFileInput();

      let completed = false;

      function finish(file) {

        if (completed) return;

        completed = true;

        input.remove();

        resolve(file || null);

      }

      input.addEventListener("change", function () {

        const file = input.files && input.files[0];

        finish(file);

      }, { once: true });

      input.addEventListener("cancel", function () {

        finish(null);

      }, { once: true });

      input.click();

    });

  }

  // =========================================
  // الاستعادة من ملف
  // =========================================

  async function restoreFromFile() {

    const file = await chooseBackupFile();

    if (!file) {

      return {
        success: false,
        message: "لم يتم اختيار ملف."
      };

    }

    return importBackup(file);

  }

  // =========================================
  // إتاحة الوظائف
  // =========================================

  window.Sahaba.backup = {

    exportBackup: exportBackup,

    validateBackup: validateBackup,

    importBackup: importBackup,

    chooseBackupFile: chooseBackupFile,

    restoreFromFile: restoreFromFile

  };

})();
