# Backend plan

This plan is for the reusable cabin website. We will use one codebase and a separate installation for each client. The public site asks the owner about a stay through WhatsApp. An admin records confirmed bookings in the calendar.

## What works now

- Cabins, photos, public calendar, private notes, and site settings have an API.
- Each admin has a separate login and can change their own password.
- The app stops two confirmed bookings from using the same dates through its API.
- `npm run backup` makes a manual copy of the database and photos.
- Photos from draft cabins need an admin login.

## Part 1 — Safe data changes

**Goal:** Update a client's database when the code changes, without losing old data.

- [ ] Add numbered database migrations and a table that records which migrations ran.
- [ ] Move the current table creation and the special currency change into that system.
- [ ] Add a database rule that rejects overlapping confirmed stays for one cabin. Keep the rule that a guest may leave on the same day another guest arrives.
- [ ] Test an upgrade from an older database and test the calendar rule with two connections.

**Done when:** An old test database upgrades once, keeps its data, and rejects an overlapping confirmed stay even when a write does not use the API.

## Part 2 — Better photo storage

**Goal:** Make photos fast to load and safe to publish.

- [ ] Check that each upload is a real image, not just a file with an image name.
- [ ] Make small and large versions for the site, and keep photo order and cover choices working.
- [ ] Remove hidden camera and location data from public images.
- [ ] Remove unused files when an upload or a photo change fails.
- [ ] Test upload, replacement, deletion, and access to draft photos.

**Done when:** A large valid photo becomes smaller site images; an invalid file is rejected; no private location data or unused file remains.

## Part 3 — Admin account recovery

**Goal:** Help a client recover access without sharing one account.

- [ ] Let an owner reset another admin's password and close that person's old logins.
- [ ] Add an **owner** role for account recovery. Only an owner may reset or disable another account.
- [ ] Let an owner disable an old account. Keep at least two active admins and one active owner.
- [ ] Record these actions in the change history.
- [ ] Test lost-password, disabled-account, and last-two-admin cases.

**Done when:** A disabled account cannot log in, a regular admin cannot change other accounts, and the client always has at least two active admins and one owner. The current self-service password change already works.

## Part 4 — Backups and recovery

**Goal:** Recover a client site after a server or disk problem.

- [ ] Run backups on a schedule and keep a copy outside the server.
- [ ] Decide how long to keep old copies and who may access them.
- [ ] Add a clear restore procedure, then test it with a separate test installation.
- [ ] Check that the restored site has its cabins, bookings, admin accounts, and photos.

**Done when:** We can restore a test client from a backup without changing another client's data. The manual backup command already works.

## Part 5 — First client installation

**Goal:** Give each client a stable, separate site.

- [ ] Write a repeatable setup for domain, HTTPS, server process, `DATA_DIR`, and backup location.
- [ ] Keep client settings and files separate. Do not put passwords or client data in Git.
- [ ] Add useful error logs and checks that show when the server is down.
- [ ] Test a fresh installation from the README, including two admins and a published cabin.

**Done when:** A new client can get a working site from the same code, and restarting the server does not lose data or photos.

## Part 6 — Prices by date (later)

The current backend can show one simple price and a text label for each cabin. Some clients may want a different price for weekends or seasons. We will define the business rules with a real client before building this part.

## Work order

1. Build **Part 1** first. The other parts will need safe database updates.
2. Build **Parts 2 and 3** next. They can be separate changes.
3. Build **Part 4**, then use it during **Part 5**.
4. Build **Part 6** only when a client gives us clear price rules.

## Useful words / Palabras útiles

| English | Español |
| --- | --- |
| backend | parte del servidor |
| migration | migración de datos |
| upgrade | actualización |
| overlap | superposición de fechas |
| metadata | datos ocultos del archivo |
| recovery / restore | recuperación / restaurar |
| deployment | puesta en producción |
| separate installation | instalación separada |
