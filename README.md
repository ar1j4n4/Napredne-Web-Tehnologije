# 🍽️ MealSync — Faza 3

**Napredne web tehnologije (NWT) | FESB Split | Grupa 3**

**Status projekta:** Faza 3 — Napredne funkcionalnosti i poslovna logika

MealSync je web-aplikacija za pregled ponude obroka, naručivanje hrane i organizaciju preuzimanja narudžbi. Sustav povezuje tri korisničke uloge: **CUSTOMER**, **MANAGER** i **KITCHEN**.

Nakon uspješno završenih Faza 1 i 2, u kojima su postavljeni temelji aplikacije, autentifikacija korisnika, upravljanje ponudom i osnovni sustav naručivanja, **Faza 3 usmjerena je na napredna poslovna pravila, pouzdanost narudžbi, automatizaciju i komunikaciju u stvarnom vremenu.**

Implementacija Faze 3 će se integrirati kroz sedam zasebnih GitHub doprinosa.

---

## 🎯 Ciljevi Faze 3

Glavni cilj je nadograditi postojeću aplikaciju naprednim funkcionalnostima koje osiguravaju pouzdan, siguran i učinkovit proces naručivanja i preuzimanja hrane.

### 1. Pouzdano i sigurno naručivanje
- Atomarno kreiranje narudžbi korištenjem PostgreSQL transakcija.
- Sprječavanje naručivanja više porcija od raspoložive količine.
- Zaštita kapaciteta termina preuzimanja pri istodobnim zahtjevima.
- Idempotentno kreiranje narudžbi — ponovljeni zahtjev ne smije proizvesti dvostruku narudžbu.

### 2. Napredni životni ciklus narudžbe
- Sigurno otkazivanje narudžbi.
- Povrat rezerviranih porcija i kapaciteta prilikom otkazivanja.
- Kontrolirani prijelazi između statusa narudžbe.
- Podrška za statuse `CANCELLED` i `NO_SHOW`.
- Sprječavanje nedopuštenih promjena i ponovljenog vraćanja resursa.

### 3. Komunikacija u stvarnom vremenu
- Integracija **Socket.IO** tehnologije.
- Automatsko obavještavanje korisnika o promjenama narudžbi.
- Real-time ažuriranje kuhinjskog sučelja.
- Sigurna komunikacija putem autentificiranih korisničkih i kuhinjskih kanala.
- Automatsko ponovno povezivanje i sinkronizacija podataka nakon prekida veze.

### 4. Obavijesti i automatizacija
- Sustav trajno pohranjenih korisničkih obavijesti.
- Označavanje obavijesti kao pročitanih i nepročitanih.
- Automatizirano održavanje narudžbi i termina.
- Obrada narudžbi koje nisu preuzete (`NO_SHOW`).
- Sigurno ponavljanje pozadinskih zadataka bez neželjenih dvostrukih promjena.

### 5. Napredno korisničko sučelje
- Poboljšani postupak naručivanja.
- Sigurno ponavljanje zahtjeva u slučaju mrežnih problema.
- Mogućnost otkazivanja narudžbe iz korisničkog sučelja.
- Pregled i upravljanje obavijestima.
- Automatsko osvježavanje relevantnih podataka nakon promjena na serveru.

---

## 👥 Podjela zadataka — Grupa 3

Faza 3 podijeljena je na **sedam međusobno povezanih implementacijskih cjelina**.

| Redoslijed | Član | Zaduženje |
|---|---|---|
| **F3-1** | **Luka Rogošić** | Proširenje Prisma modela, novi statusi narudžbi, model obavijesti i migracija baze. |
| **F3-2** | **Ivan Galić** | Atomarno naručivanje, zaštita od konkurentnih zahtjeva, kontrola kapaciteta i idempotency. |
| **F3-3** | **Gabriel Kokan** | Otkazivanje narudžbi, siguran povrat resursa i upravljanje životnim ciklusom narudžbe. |
| **F3-4** | **Arijana Radeljak** | Sustav obavijesti, upravljanje pročitanim obavijestima, pozadinski zadaci i NO_SHOW automatizacija. |
| **F3-5** | **Karlo Dragun** | Socket.IO backend, autentifikacija real-time komunikacije, privatni kanali i integracijski testovi. |
| **F3-6** | **Tino Sablić** | Frontend real-time komunikacija, ponovno povezivanje, Redux stanje i REST sinkronizacija. |
| **F3-7** | **Mateo Jeličić** | Napredno customer sučelje, sigurno ponavljanje narudžbi, otkazivanje i prikaz obavijesti. |

**Voditelj grupe i uredne GitHub integracije:** Ivan Galić

Svaki član odgovoran je za implementaciju, razumijevanje i provjeru svojeg dijela projekta.

---

## 🛠️ Tehnologije

U Fazi 3 nastavljamo koristiti postojeći tehnološki stack, uz proširenje sustava za komunikaciju u stvarnom vremenu.

| Područje | Tehnologije |
|---|---|
| **Frontend** | React, TypeScript, Vite |
| **Upravljanje stanjem** | Redux Toolkit |
| **Backend** | Node.js, Express, TypeScript |
| **Baza podataka** | PostgreSQL, Prisma ORM |
| **Autentifikacija** | JWT, Role-Based Access Control (RBAC) |
| **Real-time komunikacija** | Socket.IO |
| **Validacija** | Zod |
| **Testiranje** | Vitest, Supertest, integracijski testovi |
| **Razvojno okruženje** | Docker Compose, npm workspaces |
| **Verzioniranje i suradnja** | Git, GitHub, GitHub Issues i Pull Requests |

### Arhitektura sustava

```text
              KORISNIK
                 |
                 v
        React + TypeScript
          Redux Toolkit
                 |
          HTTP / Socket.IO
                 |
                 v
        Node.js + Express
        JWT / RBAC / Zod
                 |
                 v
            Prisma ORM
                 |
                 v
           PostgreSQL
```

PostgreSQL ostaje glavni izvor podataka, dok Socket.IO omogućuje pravovremeno obavještavanje klijenta o promjenama.

---

## 🚀 Lokalno pokretanje i demonstracija — aktualni operativni postupak

Preduvjeti: **Node.js 22+**, npm 10+, Docker Desktop s `docker compose`, Windows CMD; PostgreSQL 17-alpine dolazi kroz `docker-compose.yml`. Povijesni plan Faze 3 iznad zadržan je kao najava, a ove upute opisuju **aktualan način pokretanja**.

**1. Provjeri baze i port prije bilo kakve naredbe koja mijenja podatke.** Standardni compose iz repozitorija mapira PostgreSQL na `localhost:5432` (ako na računalu već postoji primjerak na `55432`, u `.env` moraju biti odgovarajući URL-ovi). Ne koristi `docker compose down -v`, `prisma migrate reset` ili reset volumena.

```cmd
cd /d "%USERPROFILE%\Napredne-Web-Tehnologije"
docker compose ps
if not exist ".env" copy ".env.example" ".env"
notepad .env
```

Ako `.env` već postoji, **nemoj je prepisivati** naredbom `copy`; samo je otvori. Provjeri da `DATABASE_URL` sadrži `/mealsync` i `TEST_DATABASE_URL` `/mealsync_test`, na ispravnom **portu** iste ili odvojene PostgreSQL instance; URL-ovi **nikad** ne smiju pokazivati na istu bazu. Nemoj spremati stvarnu `.env` u Git.

**2. Generiraj snažnu, jedinstvenu lokalnu JWT tajnu.** Javni placeholder iz `.env.example` namjerno **ne prolazi** startup validaciju. Ova naredba ispiše primjer **novog, nasumičnog** ključa; kopiraj ga u **svoju lokalnu** `.env` u polje `JWT_SECRET=` i ne dijeli ga:

```cmd
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
notepad .env
```

**NIKAD** nemoj kopirati dobiveni ključ u README, Issue, PR ili commit. Promjena JWT ključa čini sve postojeće tokene nevažećima: odjavi se i prijavi ponovno (po potrebi ukloni stari `mealsync.auth.token` iz browser localStoragea). U produkciji koristi zasebno generirani ključ kroz secrets/okoliš, a ne javni `.env.example`.

**3. Postavi ovisnosti i pripremi samo potrebne strukture.** Ako je PostgreSQL već podignut, ne treba ga ponovno stvarati. Nikada ne resetiraj postojeću bazu; migracije su već povijesno primijenjene u postojećem razvojnom okruženju.

```cmd
npm ci
npm run db:up
npm run prisma:generate
npm run prisma:deploy
```

Nakon `db:up` provjeri `docker compose ps` i poklapanje porta s `.env`. Na već popunjenoj bazi `prisma:deploy` primjenjuje **isključivo migracije koje nedostaju**; prije izvršenja na nepoznatoj bazi provjeri connection URL i napravi sigurnosnu kopiju. Ovaj QC patch **ne donosi novu migraciju**.

**4. Sigurno popuni lokalnu demo bazu (opcionalno, eksplicitno).** Seed je sada **aditivan i idempotentan**: ne briše narudžbe, porcije, korisnike ili postojeće lozinke/uloge. Dopušten je samo za lokalni host, imenovanu development/demo/test bazu, uz eksplicitnu potvrdu. Pokreni ga samo nakon provjere aktivne `DATABASE_URL`:

```cmd
set "DEMO_SEED_CONFIRM=LOCAL_ONLY"
npm run prisma:seed
set "DEMO_SEED_CONFIRM="
```

Ako seed ne uspije, ne nastavljaj s resetom baze. Seed koristi *Europe/Zagreb* poslovni dan i dodaje demonstracijske obroke/termine za današnji i sljedeći dan, samo kada takve stavke još ne postoje. Svi upisi izvršavaju se u jednoj transakciji. Postojeće narudžbe i njihove rezervacije ostaju nepromijenjene. Ne pokreći ga na stvarnim produkcijskim podacima.

**Demo računi**, samo ako ih je seed prvi put upravo stvorio: `customer@mealsync.local`, `manager@mealsync.local`, `kitchen@mealsync.local`, početna lokalna lozinka `MealSync123!`. Ako je račun već postojao, seed **ne mijenja** njegovu lozinku, ulogu ni profil; koristi postojeće pristupne podatke. Ovo su javno poznati **samo lokalni demo računi**; ne izlagati ih internetu ili produkciji.

**5. Pokreni aplikaciju i demonstriraj role**:

```cmd
npm run dev
```

Frontend: `http://localhost:5173`, backend: `http://localhost:4000`, health: `http://localhost:4000/api/health`. CUSTOMER: `/menu` → odaberi odgovarajući datum → košarica → kompatibilni pickup termin → prednarudžba → obavijesti/otkazivanje. MANAGER: `/manager/meals`, `/manager/catalog`, `/manager/slots`, uključujući sigurne izmjene termina. KITCHEN: `/kitchen` i dopuštene promjene statusa. Za drugu ulogu koristi odjavu i novu prijavu. Nevažeću staru sesiju možeš ukloniti kroz logout/browser storage.

**6. Automatski maintenance (Faza 3) uključi isključivo namjerno.** Prema zadanim postavkama `CRON_ENABLED=false` i prikazuje se `[maintenance] disabled`; u `.env` promijeni na `CRON_ENABLED=true` **samo** za demonstraciju NO_SHOW i zatvaranja prošlih termina. Potom ponovno pokreni backend. Scheduler odmah izvršava jedan ciklus, a zatim svakih 60 sekundi; to može **trajno ažurirati status postojećih proteklih narudžbi**, pa se za sigurnu demonstraciju preporučuje zasebna lokalna demo/test baza. `NODE_ENV=test` uvijek isključuje stvarni scheduler. `SIGINT`/`SIGTERM` zaustavlja timer. **Ne omogućavaj ga olako nad postojećom razvojnom bazom s povijesnim narudžbama.**

**7. Testovi — isključivo izolirana `mealsync_test` baza.** Prije naredbe `npm test` ponovno provjeri vrijednost `TEST_DATABASE_URL` u lokalnoj `.env` (host, port, DB) i uvjeri se da to nije `mealsync`. Test runner sam ponovno provjerava različitost URL-ova i zahtijeva točan naziv `mealsync_test`; testovi stvaraju i brišu testne zapise te primjenjuju migracije **samo na testnu bazu**.

```cmd
npm run prisma:generate
npm run typecheck
npm run build
npm test
```

Ako u `.env` imaš drukčije portove/instance (npr. `5432`/`55432`), **najprije** potvrdi da oba URL-a pokazuju na namijenjene baze. Uobičajen razvojni `npm run dev` ne pokreće testni seed i ne briše DB zapise. Promjene manager termina sa starim narudžbama odbijaju se HTTP 409; kapacitet se ne smije spustiti ispod rezerviranog broja.

---

## 🧪 Testiranje i provjera ispravnosti

Faza 3 uključuje testiranje naprednih poslovnih scenarija:

- Konkurentno naručivanje posljednje raspoložive porcije.
- Istodobna rezervacija posljednjeg slobodnog mjesta u terminu.
- Ispravnost idempotentnih zahtjeva.
- Otkazivanje narudžbi i jednokratni povrat resursa.
- Validacija dopuštenih prijelaza statusa.
- Sigurnost i izolacija Socket.IO komunikacije.
- Ispravnost korisničkih obavijesti.
- Ponovljivo izvršavanje pozadinskih zadataka.
- Očuvanje funkcionalnosti prethodnih faza.

Osnovne provjere:

```bash
npm run prisma:generate
npm run typecheck
npm run build
npm test
```

Integracijski testovi izvršavaju se nad **zasebnom PostgreSQL testnom bazom**, odvojenom od razvojnih podataka.

---

## 🔀 GitHub workflow

Projekt se razvija kroz zasebne GitHub Issues, feature branchove, Pull Requestove i međusobne preglede koda.

**Obvezni redoslijed integracije Faze 3:**

1. Luka Rogošić — `feat/f3-domain-foundation`
2. Ivan Galić — `feat/f3-atomic-orders-idempotency`
3. Gabriel Kokan — `feat/f3-order-cancellation-lifecycle`
4. Arijana Radeljak — `feat/f3-notifications-maintenance`
5. Karlo Dragun — `feat/f3-realtime-server-tests`
6. Tino Sablić — `feat/f3-client-realtime-reconnect`
7. Mateo Jeličić — `feat/f3-advanced-customer-ui`

Svaki novi branch nastaje iz ažurirane grane `main`, nakon integracije prethodnog doprinosa.

Takav redoslijed osigurava pravilno povezivanje međusobno ovisnih modula i očuvanje postojećeg funkcionalnog sustava.

---

## 📌 Sljedeći koraci — Faza 4

Nakon završetka Faze 3 projekt se nastavlja završnom fazom razvoja.

Planirani fokus Faze 4 uključuje:

- Završnu analitiku i izvještavanje.
- Naprednije pretraživanje i filtriranje.
- End-to-end testiranje.
- CI/CD automatizaciju.
- Deployment aplikacije.
- Dodatna sigurnosna i produkcijska poboljšanja.
- Završnu dokumentaciju i demonstraciju sustava.

---

**MealSync · Grupa 3 · Napredne web tehnologije · FESB Split**