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

SUPER ADMIN (Dec 29, 2026)
- In the New Staff tab, give Imam Lawal Abubakar the StaffRole "Super Admin" and a PIN.
- In Settings, set OwnerRoleNames to:  CEO, Super Admin   (so the OIC phone app treats him as owner too).
- Only the super admin adds staff, changes staff PINs and gives customers a Customers app PIN.
  The owner (CEO) sees every page, approves orders and can block or allow a customer's app access.

ORDERS
- Reps and the owner take orders on the OIC calculator (BASE/). The office app has a "+ New order"
  button that opens it, for staff who take a customer's call and enter the order for them.
- Customers order on the Customers app (BASE/customer/), which uses the same OIC calculator look.
- Every order for a named customer waits in Current orders until the owner approves it.
  Stock goes down only on approval. A walk-in paid in full is approved automatically when stock allows.

CUSTOMERS APP
- Home is a bank-style page: what the customer owes now, last payment, recent transactions.
- Statement: every order and payment with the running balance, date pickers, and a receipt per line.
