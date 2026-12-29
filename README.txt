OIC APP v2.3 (Orders Intelligent Calculator: offline + payments + owner approval)
AHLIY IMAM Software Solutions (A.I. Software Solutions)

FILES (all go to the TOP of your GitHub repository)
index.html     the screens (new: Approvals button and screen, Owner only)
app.js         the screen logic (root column names, approval badges, Approvals screen)
db.js ids.js pin.js store.js sync.js   the offline engine (sync.js: approval status download, owner calls)
settings.js    YOU EDIT THIS: web app URL and sync key
sw.js          offline copy keeper (CACHE_VERSION is now oic-v2.3.0)
manifest.json, icon-192.png, icon-512.png, logo.jpg

THIS VERSION NEEDS Code.gs v2.1 (a separate file: it goes into Apps Script, NOT GitHub)
and a Sheet built from AI DB Root (tabs Item, New Customer, New Staff, Inventory, Stocks Out,
Stocks Out Log, Transactions, Settings, Accounts). See OIC_v2.1_Release_Notes.md.

RULES
- Never share settings.js (it holds the sync key).
- Change CACHE_VERSION in sw.js every time you change any file.
- Use a TEST Sheet and TEST key until every test passes on real phones.
