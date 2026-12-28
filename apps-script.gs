/**
 * بلدي — ربط Google Sheets
 * الاستخدام:
 * 1) افتح sheets.new واعمل شيت جديد.
 * 2) Extensions ← Apps Script، وامسح الكود اللي هناك والصق الكود ده.
 * 3) Deploy ← New deployment ← Web app
 *    Execute as: Me      Who has access: Anyone
 * 4) انسخ لينك الـ Web app (بينتهي بـ /exec) وحطه في صفحة «الربط مع Excel أونلاين» في بلدي.
 *
 * الكود بيعمل شيت لكل نوع بيانات (store / order / order_update / account / booking / message / test)
 * وبيحط صف بكل التفاصيل مع وقت الوصول.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var data = JSON.parse(e.postData.contents);
    var type = String(data.type || 'other');
    var row = data.row || {};
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var name = sheetName(type);
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);

    var keys = Object.keys(row);
    var headers = ['الوقت'].concat(keys);
    if (sh.getLastRow() === 0) {
      sh.appendRow(headers);
      sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0f766e').setFontColor('#ffffff');
      sh.setRightToLeft(true);
      sh.setFrozenRows(1);
    }
    var values = [new Date()].concat(keys.map(function (k) { return row[k]; }));
    sh.appendRow(values);
    return ContentService.createTextOutput(JSON.stringify({ ok: true, sheet: name })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput('بلدي — الربط شغال').setMimeType(ContentService.MimeType.TEXT);
}

function sheetName(type) {
  var map = {
    store: 'المتاجر',
    order: 'الطلبات',
    order_update: 'تحديثات الطلبات',
    account: 'الحسابات',
    booking: 'الحجوزات',
    message: 'الرسايل',
    test: 'تجربة'
  };
  return map[type] || 'أخرى';
}
