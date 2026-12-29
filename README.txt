OIC for AUWAL JOGANA COMMUNICATION (AJC) v2.4 + Office + Customers app
Powered by AHLIY IMAM Software Solutions (A.I. Software Solutions)

PARTS (all served from this repository on GitHub Pages)
  /            OIC phone app for sales reps (copied from Chindo's v2.4, AJC purple). Orders and payments offline.
  /office/     Office web app: one page per AppSheet menu button (see LINKS).
  /customer/   Customers app: customers sign in with customer ID + app PIN, order, see balance, send messages.
  settings.js  THE ONLY FILE TO EDIT: the AJC Apps Script /exec link and SYNC_KEY. All three apps read it.
  server/Office.gs  Goes into the sheet's Apps Script as a 2nd file BELOW Code.gs (not served).

ONE LINE in Code.gs doPost, right after   var req = JSON.parse(e.postData.contents);
  if (/^(office|customer)\./.test(String(req.action))) return json_(officeRoute_(req));

LINKS for the AppSheet menu buttons (BASE = the GitHub Pages address of this repository)
  Buz Overview ........ BASE/office/#overview      Products/Services ... BASE/office/#items
  Debtors/Prepaid ..... BASE/office/#debtors       Sales Report ........ BASE/office/#sales
  Daily Expenses ...... BASE/office/#expenses      Current Orders ...... BASE/office/#orders
  Re-Prints ........... BASE/office/#reprint       Daily Collections ... BASE/office/#collections
  Purchased Report .... BASE/office/#purchases     Statement of Accts .. BASE/office/#statement
  Authorized Staff .... BASE/office/#staff         Customers ........... BASE/office/#customers
  Customers app admin . BASE/office/#custapp       Reps' phone app ..... BASE/
  Customers app for customers: BASE/customer/

RULES
- Change CACHE_VERSION in sw.js every time you change any file.
- The sheet's PIN_SALT must never change after staff PINs are set (every PIN would stop working).
- New tabs CustomerAccess and CustomerRequests are made by Office.gs the first time they are needed.
