# MealSync — Faza 2

**Napredne web tehnologije (NWT) · FESB Split · Grupa 3**<br>
**Status projekta: Faza 2 u tijeku** · Dokumentacija ažurirana: **28. 11. 2026.**

MealSync je web-aplikacija za prikaz dnevne ponude obroka i, u sklopu Faze 2, razvoj osnovnog sustava prednarudžbi s terminima preuzimanja. Cilj je povezati tri korisničke uloge — **CUSTOMER**, **MANAGER** i **KITCHEN** — kroz React klijent, Express API i PostgreSQL bazu podataka.

> **Važno — implementirano ≠ planirano.** Ovaj README opisuje i **stvarno integrirani kod na `main` branchu** i **ciljani opseg Faze 2** iz timskog plana. Funkcionalnosti koje još nisu mergeane jasno su označene. Dokument se mora ažurirati tijekom integracije preostalih PR-ova; ne predstavlja nedovršenu Fazu 2 kao završenu.

## Sadržaj

1. [Trenutačni status i opseg](#trenutačni-status-i-opseg)
2. [Funkcionalnosti i korisničke uloge](#funkcionalnosti-i-korisničke-uloge)
3. [Tehnologije i arhitektura](#tehnologije-i-arhitektura)
4. [Struktura repozitorija](#struktura-repozitorija)
5. [Lokalno pokretanje — od nule](#lokalno-pokretanje--od-nule)
6. [Baza, Prisma i testni podaci](#baza-prisma-i-testni-podaci)
7. [API i primjeri poziva](#api-i-primjeri-poziva)
8. [Provjere i testiranje](#provjere-i-testiranje)
9. [Timski razvoj i redoslijed integracije](#timski-razvoj-i-redoslijed-integracije)
10. [Granice Faze 2 i sljedeće faze](#granice-faze-2-i-sljedeće-faze)
11. [Česti problemi i sigurnosne napomene](#česti-problemi-i-sigurnosne-napomene)

---

## Trenutačni status i opseg

### Što je zaista u `main` branchu

Stanje prema potvrđenom lokalnom `main` nakon mergea korektivnog PR-a **#21** (commit **`7a2cd5a`**, 28. 11. 2026.):

| Područje | Status | Što to znači |
| --- | --- | --- |
| **Faza 1 — vertikalni tok** | **Integrirano** | Express `/api/health`, javni DB-backed `/api/menu`, React prikaz jelovnika i provjera neispravnog datuma. |
| **F2-1 — podatkovni temelj** | **Integrirano** | Prisma modeli i migracija za korisnike/uloge, sastojke, alergene, pickup termine i osnovne narudžbe. PR [#19](https://github.com/ar1j4n4/Napredne-Web-Tehnologije/pull/19). |
| **F2-1 — korekcija Prisma sintakse** | **Integrirano** | Minimalni ispravak `schema.prisma` nakon pogreške P1012. PR [#21](https://github.com/ar1j4n4/Napredne-Web-Tehnologije/pull/21). |
| **F2-2 — auth / JWT / RBAC** | **Sljedeće za integraciju** | Issue [#17](https://github.com/ar1j4n4/Napredne-Web-Tehnologije/issues/17); endpointi za prijavu, registraciju i profil **još nisu na ovom potvrđenom `main`u**. |
| **F2-3 do F2-7** | **Planirano / čeka merge** | Frontend auth i routing, manager alati, orders API, customer naručivanje, kitchen flow i F2 acceptance testovi. |

**Zaključak za korisnika koji danas klonira repo:** može pokrenuti postojeći **jelovnik iz Faze 1** nad proširenom bazom Faze 2. Još ne treba očekivati funkcionalan login, košaricu, manager sučelje ili kitchen red narudžbi dok odgovarajući PR-ovi ne budu integrirani.

### Zašto je Faza 2 organizirana u korake?

NWT-ov okvir za Fazu 2 obuhvaća **glavne korisničke scenarije, prijavu i prava pristupa**. Tim je taj okvir konkretizirao u sedam povezanih implementacijskih koraka. Faza 2 **nadograđuje postojeći repozitorij**, bez resetiranja Faze 1 i bez preskakanja međuovisnosti među modulima.

## Funkcionalnosti i korisničke uloge

Ciljani završni opseg **Faze 2** — redci su opis onoga što se uvodi tijekom integracije, **ne tvrdnja da sve već radi**:

| Uloga / područje | Ciljana mogućnost | Implementacijski korak |
| --- | --- | --- |
| **Javno** | Pregled dnevnog jelovnika; health endpoint; strukturirani odgovor za neispravan datum. | Faza 1; već integrirano |
| **CUSTOMER** | Registracija, prijava i uređivanje osnovnog profila. | F2-2 backend + F2-3 frontend |
| **CUSTOMER** | Pregled ponude, košarica, izbor termina, osnovna prednarudžba zapisana u bazu te pregled **vlastitih** narudžbi. | F2-5 API + F2-6 UI |
| **MANAGER** | Upravljanje obrocima, njihovom dostupnošću, sastojcima, alergenima i pickup terminima/kapacitetima. | F2-4 |
| **KITCHEN** | Pregled aktivnih narudžbi i osnovni slijed statusa: `CONFIRMED → PREPARING → READY → PICKED_UP`. | F2-7 |
| **Sigurnost** | JWT autentikacija, hashirane lozinke, server-side kontrola uloga i zaštita tuđih podataka. | F2-2 te provjere u kasnijim PR-ovima |

**Važna granica:** klijentsko skrivanje stranica po ulozi nije sigurnosna zaštita. Autorizacija se mora provjeravati **na backendu**, uključujući pristup pojedinoj narudžbi. Javni `GET /api/menu` namjerno ostaje dostupan bez tokena zbog kompatibilnosti s Fazom 1.

## Tehnologije i arhitektura

### Tehnološki stack

| Sloj | Tehnologije | Uloga |
| --- | --- | --- |
| Klijent | **React 19**, **TypeScript 5.8.2**, **Vite 6.4.5** | Web sučelje i razvojni server. |
| Server | **Node.js 22+**, **Express 5**, TypeScript | HTTP API, validacija, poslovna pravila i obrada grešaka. |
| Validacija | **Zod** | Provjera ulaznih API podataka. |
| Podaci | **PostgreSQL 17**, **Prisma 6.7.0** | Relacijski modeli, migracije, upiti i seed. |
| Lokalno okruženje | **npm workspaces**, **Docker Compose** | Pokretanje klijenta, servera i baze. |
| Provjere | **TypeScript**, **Vitest**, **Supertest** | Tipovi, build i integracijski testovi. |
| Nadogradnje predviđene za F2 | JWT, hashiranje lozinki, React Router, Redux | Auth/RBAC te klijentska navigacija i stanje; uvode se odgovarajućim PR-ovima. |

Zadržavamo postojeće verzije iz repozitorija. Velike nadogradnje ovisnosti nisu dio automatskog postupka integracije Faze 2.

### Tok podataka

```text
Korisnikov preglednik
    │
    ▼
React + Vite (client, :5173)
    │ HTTP / JSON
    ▼
Express API (server, :4000)
    │ validacija (Zod), poslovna pravila, a tijekom F2 JWT/RBAC
    ▼
Prisma Client
    │
    ▼
PostgreSQL 17 (razvojno :5432)
```

Baza je izvor istine za ponudu, kapacitete i narudžbe. Košarica i korisničko stanje u pregledniku nisu zamjena za serversku provjeru dostupnosti, prava pristupa ili stvarno spremljenu narudžbu.

## Struktura repozitorija

```text
Napredne-Web-Tehnologije/
├── client/                    # React/Vite klijent
│   └── src/                   # komponente, stranice i budući F2 moduli
├── server/
│   ├── prisma/
│   │   ├── schema.prisma      # F1 + F2 domenski modeli
│   │   ├── migrations/        # F1 i F2 migracije
│   │   └── seed.ts            # razvojni demo podaci
│   ├── src/
│   │   ├── app.ts             # Express konfiguracija i registracija ruta
│   │   ├── routes/            # trenutačno menu; ostale rute dolaze kroz F2 PR-ove
│   │   └── ...                # konfiguracija i pristup bazi
│   ├── scripts/               # Windows-safe pokretač integracijskih testova
│   └── tests/                 # postojeći F1, potom F2 testovi
├── docker/
│   └── postgres/init.sql      # inicijalna test baza pri prvom startu volumena
├── docker-compose.yml        # PostgreSQL razvojni servis
├── .env.example              # primjer lokalne konfiguracije; bez stvarnih tajni
├── package.json              # root npm workspace skripte
├── package-lock.json         # zaključane ovisnosti
└── README.md
```

Prikaz je **logička struktura**; pojedine F2 rute i klijentske stranice pojavljuju se tek nakon svojih PR-ova.

## Lokalno pokretanje — od nule

### Preduvjeti

- **Node.js 22+** i **npm 10+** (`node --version`, `npm --version`).
- **Git** za kloniranje i rad s branchovima.
- **Docker Desktop / Docker Engine + Compose** za lokalni PostgreSQL (`docker info`, `docker compose version`).
- Slobodni portovi **5173**, **4000** i **5432**; druga konfiguracija zahtijeva prilagodbu `.env` datoteke.

### 1. Preuzmi projekt i pripremi konfiguraciju

```bash
git clone https://github.com/ar1j4n4/Napredne-Web-Tehnologije.git
cd Napredne-Web-Tehnologije
```

**Windows CMD:**

```cmd
copy .env.example .env
```

**Linux / macOS:**

```bash
cp .env.example .env
```

`.env` sadrži lokalne postavke; **ne dodaje se u Git**. Kad se integrira F2-2, postavi i snažan lokalni `JWT_SECRET` u skladu s tada ažuriranim `.env.example`. Nemoj spremati stvarne lozinke ili tokene u README, Issue, PR ili commit.

### 2. Instaliraj ovisnosti i pokreni bazu

Iz **roota** repozitorija:

```bash
npm ci
npm run db:up
```

`npm ci` koristi postojeći lockfile. `npm run db:up` pokreće PostgreSQL definiran u `docker-compose.yml`; **ne briše postojeći volume**.

Provjeri stanje:

```bash
docker compose ps
```

### 3. Generiraj Prisma Client i primijeni migracije

```bash
npm run prisma:generate
npm run prisma:deploy
```

Očekuju se migracije `20261027000100_f1_meal` i `20261109000100_f2_domain_foundation` (ako se radi s trenutačno potvrđenim `main` stanjem). Na bazi koja već sadrži migracije Prisma može samo prijaviti da nema novih migracija za primjenu.

**Samo na odvojenoj razvojnoj/demo bazi**, po potrebi učitaj demo podatke:

```bash
npm run prisma:seed
```

> **Upozorenje: trenutačni seed je destruktivan.** Briše postojeće narudžbe, termine, obroke i njihove poveznice prije ponovnog stvaranja demo ponude. Nemoj ga pokretati nad bazom čije podatke želiš sačuvati. Trenutačni F2-1 seed **ne stvara demo korisnike**; korisnički računi dolaze s auth PR-om F2-2.

### 4. Pokreni aplikaciju

```bash
npm run dev
```

| Usluga | Lokalna adresa |
| --- | --- |
| React sučelje | `http://localhost:5173` |
| API health | `http://localhost:4000/api/health` |
| Javni dnevni jelovnik | `http://localhost:4000/api/menu` |

Zaustavljanje razvojnih procesa: **Ctrl+C** u pripadajućem terminalu. Za zaustavljanje Compose servisa, bez brisanja volumena, koristi `npm run db:down`.

## Baza, Prisma i testni podaci

### Ključni modeli

Trenutačno proširena Prisma shema sadrži sljedeće modele:

- **`User`** — račun, jedinstveni email, hash lozinke i uloga (`Role`).
- **`Meal`** — obrok, datum ponude, raspoložive porcije i aktivnost.
- **`Ingredient` / `Allergen`** — referentni podaci povezani s obrocima preko `MealIngredient` / `MealAllergen`.
- **`PickupSlot`** — vremenski interval preuzimanja, kapacitet i broj rezerviranih narudžbi.
- **`Order` / `OrderItem`** — narudžba, pripadnost korisniku, termin, status i stavke.

Definirani statusi narudžbe: `CONFIRMED`, `PREPARING`, `READY`, `PICKED_UP`. **Postojanje modela ne znači da je endpoint za kreiranje narudžbe već implementiran.**

### Odvajanje razvojne i testne baze

U `.env.example` postoje dvije različite veze:

```dotenv
DATABASE_URL=postgresql://mealsync:mealsync@localhost:5432/mealsync?schema=public
TEST_DATABASE_URL=postgresql://mealsync:mealsync@localhost:5432/mealsync_test?schema=public
```

Testovi moraju koristiti **zasebnu `mealsync_test` bazu**. Datoteka `docker/postgres/init.sql` stvara je pri **prvoj inicijalizaciji novog Postgres volumena**. Ako koristiš stariji volume, dodatna baza možda ne postoji: to provjeri prije testiranja. **Nemoj koristiti `docker compose down -v` kao rutinsko rješenje**, jer briše podatke spremljene u volumeu.

Ako testiraš na alternativnom portu (npr. izolirani PostgreSQL na `55432`), **obje** veze u lokalnom `.env` moraju pokazivati na ispravnu izoliranu instancu; prvo provjeri gdje će se stvarno izvršiti migracije i seed.

### Demo podaci i datumi

Postojeći seed dodaje primjere obroka i pickup termina za **današnji i sljedeći UTC datum**. Pozivi s drugim datumom mogu legitimno vratiti prazan `items` niz. Uloga korisnika i rad s auth demo računima postaju demonstrabilni tek nakon F2-2.

## API i primjeri poziva

### Dostupno na trenutačno potvrđenom `main`

| Metoda | Endpoint | Pristup | Očekivanje |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Javno | HTTP 200 i `{"ok":true,"service":"mealsync-api"}`. |
| `GET` | `/api/menu` | Javno | Jelovnik za današnji UTC datum iz PostgreSQL baze. |
| `GET` | `/api/menu?date=YYYY-MM-DD` | Javno | Jelovnik za zadani datum. |
| `GET` | `/api/menu?date=nije-datum` | Javno | HTTP 400, strukturirana greška s `error.code = "VALIDATION_ERROR"`. |

Primjeri iz Windows CMD-a:

```cmd
curl -i http://localhost:4000/api/health
curl -i http://localhost:4000/api/menu
curl -i "http://localhost:4000/api/menu?date=nije-datum"
```

### Planirani Phase-2 API ugovor (još se integrira)

Ovo je **interni ugovor iz Faza-2 ZIP-a**; pojedini endpointi neće odgovarati dok ne bude mergean odgovarajući PR:

| Područje | Metoda i putanja | Tko pristupa | Korak |
| --- | --- | --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login` | Javno | F2-2 |
| Profil | `GET /api/profile`, `PATCH /api/profile` | Prijavljeni korisnik | F2-2 |
| Termini | `GET /api/pickup-slots` | `CUSTOMER` | F2-5 |
| Narudžbe | `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id` | `CUSTOMER`, samo vlastite | F2-5 |
| Manager ponuda | `/api/manager/meals...` | `MANAGER` | F2-4 |
| Manager reference | `/api/manager/ingredients...`, `/api/manager/allergens...` | `MANAGER` | F2-4 |
| Manager termini | `/api/manager/slots...` | `MANAGER` | F2-4 |
| Kitchen red | `GET /api/kitchen/orders` | `KITCHEN` | F2-7 |
| Kitchen status | `PATCH /api/kitchen/orders/:id/status` | `KITCHEN` | F2-7 |

API mora razlikovati: **400** nevaljan zahtjev, **401** neprijavljen/nevaljan token, **403** nedopuštena uloga, **404** nepostojeći ili nedostupan resurs, **409** konflikt (npr. duplikat ili nevaljana poslovna operacija), prema konkretnom endpointu.

## Provjere i testiranje

### Standardne naredbe

Pokreću se iz root direktorija repozitorija:

```bash
npm ci
npm run prisma:generate
npm run typecheck
npm run build
npm test
```

**`npm test`** koristi `TEST_DATABASE_URL`, izvršava migracije na **testnoj bazi** i potom integracijske testove. Na trenutačnom `main` to su regresijske provjere za zdravlje API-ja, DB-backed jelovnik i neispravan datum; šira F2 acceptance pokrivenost dodaje se u F2-7.

### Potvrđeno lokalnim izvršavanjem tijekom F2-1 hotfixa

Na Windows 10, s Node.js 22, npm 10 i Prismom 6.7.0 potvrđeno je sljedeće **na lokalnom testnom okruženju**:

- `npm ci` — uspješno instalirane ovisnosti;
- `prisma validate` — **PASS nakon ispravka P1012**;
- `npm run prisma:generate` — **PASS**;
- `npm run typecheck` — **PASS** (client + server);
- `npm run build` — **PASS** (client + server);
- `npm run prisma:deploy` — **PASS** na izoliranom PostgreSQL 17, uključujući F1 i F2 migraciju.

**Nije potvrđeno dostavljenim terminalskim rezultatima:** `npm run prisma:seed`, `npm test` i cjeloviti browser acceptance nakon hotfixa. Ovdje ih **ne prikazujemo kao PASS**. U trenutku provjere `npm ci` prijavio je četiri poznate ranjivosti; nisu automatski ispravljene i zahtijevaju zasebnu procjenu.

### Što treba demonstrirati do kraja Faze 2

Nakon integracije svih sedam PR-ova tim treba stvarno provjeriti:

1. F1 health/menu regresiju i HTTP 400 za neispravan datum.
2. Registraciju i prijavu, pogrešnu lozinku, 401 bez tokena i 403 za pogrešnu ulogu.
3. MANAGER uređivanje kataloga, dostupnosti obroka i pickup termina.
4. CUSTOMER tijek **jelovnik → košarica → termin → narudžba → vlastite narudžbe** uz izolaciju tuđih narudžbi.
5. KITCHEN red narudžbi i prijelaze statusa `CONFIRMED → PREPARING → READY → PICKED_UP`.
6. Da se podaci nakon osvježavanja čitaju iz baze, a ne iz mock stanja.

Rezultate treba zabilježiti prema stvarnom izvršavanju, a ne samo prema očekivanju iz koda ili README-a.

## Timski razvoj i redoslijed integracije

Projekt se razvija kroz **Issue → feature branch → ciljane izmjene → lokalna provjera → commit/push → PR → review → merge**. Svaki novi korak polazi od najnovijeg `main` brancha. **Voditelj integracije: Ivan Galić.**

| Redoslijed | Član | Branch | Fokus |
| --- | --- | --- | --- |
| 1 | **Luka Rogošić** | `feat/f2-domain-foundation` | Prisma modeli, migracija i seed. **Mergeano**, uključujući zaseban sintaktički hotfix. |
| 2 | **Gabriel Kokan** | `feat/f2-auth-rbac-api` | Backend auth, JWT, RBAC, profil i demo korisnici. |
| 3 | **Tino Sablić** | `feat/f2-client-auth-routing` | Klijentska autentikacija, routing i session state. |
| 4 | **Arijana Radeljak** | `feat/f2-manager-catalog-slots` | Manager katalog, reference i pickup termini. |
| 5 | **Ivan Galić** | `feat/f2-basic-orders-api` | Osnovni customer orders/pickup API. |
| 6 | **Mateo Jeličić** | `feat/f2-customer-order-ui` | Customer menu, košarica i narudžbe u UI-ju. |
| 7 | **Karlo Dragun** | `feat/f2-kitchen-flow-tests` | Kitchen funkcionalnost i završni F2 acceptance testovi. |

> **Napomena o README-u:** U izvornom Faza-2 delivery planu završno ažuriranje `README.md` pripada **F2-7 (Karlo)**. Ovo ranije informativno ažuriranje pod vodstvom Ivana namjerna je **dokumentacijska iznimka**. Kada se radi F2-7, ovaj README treba **uskladiti sa stvarno integriranim stanjem**, a ne slijepo zamijeniti kraćim snapshotom iz ZIP-a.

Za tehnički rad svakog člana primaran je njegov **individualni folder iz `MealSync_Faza2_Grupa3_GitHub_Paket.zip`** (`README_*`, `FILE_MANIFEST.md`, `ISSUE_BODY.md`, `PR_BODY.md`, `github-ready/`) zajedno sa zajedničkim dependency/merge planom. Delivery dokumenti iz ZIP-a ne kopiraju se u aplikacijski repozitorij, osim datoteka eksplicitno dopuštenih manifestom.

## Granice Faze 2 i sljedeće faze

Faza 2 ima namjerno **osnovni** tijek naručivanja i preuzimanja. Sljedeće mogućnosti **nisu acceptance zahtjev te faze** i ne treba ih predstavljati kao implementirane:

- konkurentno zauzimanje posljednje porcije ili termina i završna transakcijska/retry strategija;
- idempotency, proširena cancellation pravila i exactly-once povrat resursa;
- puni životni ciklus narudžbe, automatski `NO_SHOW` i background/cron poslovi;
- Socket.IO, realtime obavijesti, reconnect i notifikacijski sustav;
- završna analitika, šire E2E pokriće, CI/deployment i produkcijsko očvršćivanje.

Preciznu raspodjelu tih nadogradnji između Faze 3 i Faze 4 treba ponovno potvrditi prema aktualnim pravilima kolegija i dogovoru tima.

## Česti problemi i sigurnosne napomene

| Simptom | Što prvo provjeriti |
| --- | --- |
| `P1012` pri Prisma validaciji | Koristi najnoviji `main` s ispravkom PR-a #21; provjeri `server/prisma/schema.prisma`. |
| `Environment variable not found: DATABASE_URL` | Postoji li lokalni `.env` i je li `DATABASE_URL` postavljen? `prisma validate` traži konfiguraciju čak i kad ne kontaktira bazu. |
| PostgreSQL `connection refused` | Radi li Docker Engine, je li baza spremna i odgovara li port u `.env` stvarnom kontejneru? |
| `mealsync_test` ne postoji | `init.sql` se izvršava samo pri inicijalizaciji **novog** volumena; postojeći volume ne resetiraj bez izričite odluke. |
| Jelovnik je prazan | Provjeri datum upita i sadržaj baze. Seed koristi današnji i sljedeći UTC datum. |
| TypeScript ne pronalazi Prisma modele | Nakon migracijske/schema promjene ponovi `npm run prisma:generate`, zatim `npm run typecheck`. |
| `npm test` pada zbog baze | Provjeri `TEST_DATABASE_URL`; ona ne smije pokazivati na bazu s podacima koje želiš sačuvati. |
| `npm audit` prijavljuje ranjivosti | Analiziraj zahvaćene pakete; **ne pokreći naslijepo `npm audit fix --force`** niti mijenjaj zaključane verzije bez reviewa. |

**Sigurnost i podaci:** `.env`, tokeni, pristupne lozinke, `node_modules/`, `dist/` i lokalni testni artefakti nisu dio commita. Demo lozinke, kada ih F2-2 uvede, vrijede isključivo za lokalnu demonstraciju i ne smiju se ponovno koristiti u stvarnim sustavima. Migracije i seed izvršavaju se nad jasno identificiranom razvojnom/testnom bazom.

---

**MealSync · Grupa 3 · Napredne web tehnologije, FESB Split**<br>
Dokumentacija predstavlja provjereni presjek integracije na datum naveden na vrhu; za novije stanje pogledati `main`, povezane Issuee i mergeane Pull Requestove.
