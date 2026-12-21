# 🍽️ MealSync

**Napredne web tehnologije (NWT) | FESB Split | Grupa 3 | Akademska godina 2026./2027.**

**Status razvoja:** četiri projektne faze implementirane; završna isporuka uključuje automatizirane testove, GitHub Actions i pripremljenu produkcijsku konfiguraciju. **Javna objava i konačni prihvat potvrđuju se zasebno, stvarnim testovima na dostupnoj adresi.**

MealSync je web-aplikacija za **pregled dnevnog jelovnika, prednarudžbu obroka i organizirano preuzimanje hrane**. Povezuje kupce, kuhinju i voditelja ponude: kupac naručuje, kuhinja prati pripremu, a voditelj upravlja obrocima, sastojcima, alergenima, terminima i kapacitetima. Sustav vodi računa o raspoloživim porcijama, konkurentnim narudžbama, povijesti statusa i stvarnom vremenu preuzimanja.

---

## 🎯 Što aplikacija omogućuje?

| Uloga | Glavne mogućnosti | Stranice |
|---|---|---|
| **CUSTOMER** (kupac) | Javni jelovnik, pretraživanje i filtri, košarica, izbor termina, sigurna potvrda i otkazivanje, vlastite narudžbe i obavijesti. | `/menu`, `/cart`, `/orders`, `/notifications`, `/profile` |
| **KITCHEN** (kuhinja) | Interaktivni red aktivnih narudžbi, dopuštene promjene statusa, pretraga/paginacija i operativni dashboard. | `/kitchen`, `/dashboard`, `/profile` |
| **MANAGER** (voditelj) | Obroci i fotografije, katalog sastojaka/alergena, termini i kapaciteti, povijest svih narudžbi, analitika i dashboard. | `/manager/meals`, `/manager/catalog`, `/manager/slots`, `/manager/orders`, `/dashboard`, `/profile` |
| **Gost** | Pregled javnog jelovnika, registracija i prijava. | `/menu`, `/register`, `/login` |

### Ključna poslovna pravila

1. **Porcije i termini nisu isto:** svaki obrok ima `availablePortions`; termin ima `capacity` izražen brojem **narudžbi**, `reservedOrders` i `maxOrderSize` (maksimalan zbroj porcija po jednoj narudžbi).
2. **Sve ili ništa:** narudžba atomarno zauzima mjesto i sve odabrane porcije. Ako samo jedan uvjet ne vrijedi, transakcija se poništava. Paralelni zahtjevi ne mogu oba zauzeti posljednju porciju ili mjesto.
3. **Bez dvostrukih narudžbi:** obavezan `Idempotency-Key` omogućuje sigurno ponavljanje iste potvrde; isti ključ s promijenjenim sadržajem se odbija.
4. **Statusi:** `CONFIRMED → PREPARING → READY → PICKED_UP`, uz `CANCELLED` i `NO_SHOW`. Kuhinja ne smije proizvoljno preskakati korake. Otkazivanje prije pripreme i početka termina vraća porcije i mjesto **samo jednom**; `NO_SHOW` ih ne vraća u ponudu.
5. **Vrijeme i preuzimanje:** sve poslovne datume računamo u `Europe/Zagreb`; ne dopuštamo prošle, nelogične ili preklapajuće termine. Termin s poviješću narudžbi ima dodatna ograničenja izmjene, a kapacitet ne smije pasti ispod rezerviranog.
6. **Prava pristupa:** backend provjerava JWT, trenutačnu ulogu i vlasništvo nad narudžbom/obavijesti. React navigacija samo pomaže korisniku; nije sigurnosna granica.

---

## ✨ Korisničko sučelje

Nakon osnovnih funkcionalnosti aplikacija je završno usklađena tako da različite stranice koriste **jedinstven izgled**, bez zamjene postojećega React sustava velikom UI bibliotekom.

- **Light i dark način:** ikona sunca/mjeseca u glavnoj navigaciji, CSS varijable za kontrast i pamćenje odabira u pregledniku.
- **Navigacija:** pomična animirana traka za aktivne stavke na desktopu; zaseban gumb „Odjava”; hamburger izbornik s animacijom i podnavigacijom uloga pri širini **650 px i manje**.
- **Responzivnost:** standardne širine panela i kartica, usklađeni razmaci, semantički razdjelnici, prilagodljive forme, horizontalno pomicanje širokih tablica unutar njihovih okvira i mobilna paginacija s gumbima u prvom retku.
- **Jelovnik i košarica:** pretraga, sortiranje i filtri, sažetiji prikaz obroka, fotografije/minijature, unos količine, jedan datum narudžbe i pregledna potvrda.
- **Voditelj i kuhinja:** akcijski gumbi prikazuju se prema odabranom retku; ujednačeni obrasci, checkboxovi i poruke za prazne rezultate; čitljiv prikaz jednog datuma i vremenskog raspona termina.
- **Obavijesti i statusi:** statusne oznake usklađene s dashboardom, čitljiv datum/vrijeme, zajednička paginacija i jasna stanja učitavanja/pogreške.
- **Pristupačnost:** označena polja, vidljiv fokus tipkovnice, osnovna podrška za `prefers-reduced-motion` i pažljivije ponašanje skrolanja pri osvježavanju popisa.

Usklađivanje prikaza **ne zamjenjuje** validaciju na serveru. Primjerice, zahtjev bez sastojka, nevaljana izmjena termina ili prekoračen kapacitet mora biti odbijen čak i kada se ne koristi React obrazac.

---

## 🛠️ Tehnologije i njihova uloga

| Područje | Tehnologija | Zašto se koristi |
|---|---|---|
| **Frontend** | **React 19**, TypeScript, **Vite 6** | Komponente stranica, tipizirani podaci, razvojni server i produkcijski build. |
| **Navigacija i stanje** | React Router 7, Redux Toolkit | Zaštićene rute po ulozi; stanje sesije, košarice i signali za osvježavanje. |
| **Backend** | Node.js 22+, **Express 5**, TypeScript | HTTP REST API, poslovni servisi i centralna obrada pogrešaka. |
| **Validacija i sigurnost** | Zod, JWT, bcryptjs, Helmet, CORS | Provjera podataka, prijava, hashiranje lozinki i kontrola pristupa. |
| **Podaci** | **PostgreSQL 17**, **Prisma 6.7** | Relacije, indeksi, migracije, transakcije i trajno čuvanje narudžbi. |
| **Stvarno vrijeme** | Socket.IO | Privatni događaji o promjeni narudžbe, obavijesti i termina; REST ponovno učitavanje nakon reconnecta. |
| **Testiranje** | Vitest, Supertest, Playwright (Chromium), Node test runner | Unit i API/DB testovi, stvarni korisnički tokovi u pregledniku i release smoke provjere. |
| **Automatizacija** | GitHub Actions | Provjere TypeScript koda, builda, unit/integration i E2E testova uz svaki PR i push u `main`. |
| **Okruženje i isporuka** | npm workspaces, Docker Compose, Caddy | Zajedničke skripte, lokalni PostgreSQL i pripremljen HTTPS reverse proxy za jedan VPS. |
| **Suradnja** | Git, GitHub Issues, Pull Requests, review | Vidljivi doprinosi, pregled i kontrolirana integracija promjena. |

### Arhitektura sustava

```text
          KORISNIK U PREGLEDNIKU
                    │
                    ▼
         React + TypeScript + Vite
         React Router / Redux Toolkit
                    │
          HTTPS REST / Socket.IO
                    │
                    ▼
           Node.js + Express 5
            JWT / RBAC / Zod
                    │
                    ▼
                Prisma ORM
                    │
                    ▼
               PostgreSQL 17

    Fotografije JPEG → datoteke na trajnom volumenu
    Promjena u bazi → Socket.IO signal → REST refetch
```

**Klijent ne odlučuje o stanju narudžbe.** Backend provjerava uvjete u transakciji, PostgreSQL čuva konačno stanje, a Socket.IO obavještava relevantne korisnike da ponovno učitaju podatke. Slike obroka spremaju se kao datoteke izvan baze; baza pamti naziv datoteke. U produkciji su potrebni trajni volumeni za **bazu i fotografije**.

---

## 👥 Razvoj projekta — sve četiri faze

Projekt je razvijan kroz četiri cjeline. Tablice sažimaju **dokumentiranu raspodjelu rada**, a detalji stvarno integriranog koda i autorstva pojedinih commitova vidljivi su u GitHub povijesti. Kasnije korekcije samo nadograđuju izvorni rad i ne brišu doprinos njegovih autora.

### Faza 1 — početni projekt i prvi spojeni tok

**Rezultat:** postavljeni su React frontend, Express API, PostgreSQL/Prisma baza i javni jelovnik povezan sa stvarnim zapisima; uvedene su početne provjere.

| Član | Glavni doprinos |
|---|---|
| **Gabriel Kokan** | Početni Node.js/Express/TypeScript server, konfiguracija okruženja, obrada pogrešaka i `/api/health`. |
| **Tino Sablić** | React/Vite/TypeScript klijent, ulazna komponenta, početni stilovi i razvojni build. |
| **Ivan Galić** | Zajednički npm workspace, root skripte, `package-lock.json`, `.gitignore`, `.env.example` i organizacija repozitorija. |
| **Luka Rogošić** | PostgreSQL kroz Docker, početni Prisma model obroka, migracije, seed i skripte baze. |
| **Arijana Radeljak** | Javni `GET /api/menu`, validacija datuma i povezivanje API-ja s Prisma podacima. |
| **Mateo Jeličić** | Početni dnevni jelovnik u Reactu, API helper, tipovi i stanja učitavanja/pogreške. |
| **Karlo Dragun** | Vitest/Supertest integracijske provjere jelovnika i healtha te testni runner. |

### Faza 2 — korisničke uloge i osnovno naručivanje

**Rezultat:** uvedeni su prijava, registracija, prava pristupa, manager katalog/termini, košarica, narudžbe i kuhinjski red.

| Član | Glavni doprinos |
|---|---|
| **Luka Rogošić** | Proširenje Prisma sheme: korisnici/uloge, sastojci, alergeni, termini, narudžbe i stavke; inkrementalne migracije. |
| **Gabriel Kokan** | Registracija/prijava, bcrypt/JWT, server-side RBAC, profil i demonstracijski računi. |
| **Tino Sablić** | React Router, Redux sesija, prijava/registracija/profil i zaštićena navigacija. |
| **Arijana Radeljak** | Manager API i sučelje za obroke, sastojke, alergene i termine. |
| **Ivan Galić** | Customer API za potvrdu i pregled vlastitih narudžbi te dohvat termina. |
| **Mateo Jeličić** | Košarica s ograničenjima količine, odabir termina, potvrda i prikaz korisničkih narudžbi. |
| **Karlo Dragun** | Kuhinjski red, API promjene statusa, React kuhinjska stranica i acceptance testovi uloga. |

### Faza 3 — napredna pravila, realtime i automatizacija

**Rezultat:** uvedeni su atomarna rezervacija, idempotentne narudžbe, kontrolirani životni ciklus, spremljene obavijesti, Socket.IO i održavanje proteklih termina.

| Član | Glavni doprinos |
|---|---|
| **Luka Rogošić** | Prisma modeli i migracije za prošireni status narudžbe, idempotentnost i obavijesti. |
| **Ivan Galić** | Serializable transakcije, zaštita posljednje porcije/mjesta, konkurentnost i `Idempotency-Key`. |
| **Gabriel Kokan** | Sigurno otkazivanje, jednokratni povrat resursa i pravila prijelaza statusa. |
| **Arijana Radeljak** | Trajne obavijesti, read/unread API, scheduler, zatvaranje termina i `NO_SHOW` bez duplikata. |
| **Karlo Dragun** | Socket.IO backend, autentificirane privatne sobe i testovi izolacije realtime komunikacije. |
| **Tino Sablić** | React/Redux realtime klijent, reconnect, REST sinkronizacija i čišćenje sesije nakon odjave. |
| **Mateo Jeličić** | Napredno customer sučelje: siguran retry, otkazivanje narudžbi i obavijesti. |

### Faza 4 — završno dotjerivanje, testovi, CI i priprema isporuke

**Rezultat:** pripremljeni su širi regresijski i preglednički testovi, automatizirane GitHub provjere, produkcijska konfiguracija i završna dokumentacija; dodatno je učvršćen već razvijeni UI i poslovni rubni slučajevi.

| Član | Glavni doprinos |
|---|---|
| **Luka Rogošić** | Prošireni unit/API/DB regresijski testovi te provjere poslovnih ograničenja i izolirane testne baze. |
| **Gabriel Kokan** | Playwright E2E, reproducibilni testni fixtures, izolirana E2E baza i korisnički tok CUSTOMER → KITCHEN → CUSTOMER. |
| **Karlo Dragun** | Produkcijska Docker/Caddy konfiguracija za HTTPS/WSS, PostgreSQL, trajne slike i jednu scheduler instancu. |
| **Tino Sablić** | GitHub Actions CI za tipizaciju, build, unit/API/DB i Chromium E2E; ciljane korekcije kompatibilnosti E2E skripti otkrivene stvarnim CI izvršavanjem. |
| **Mateo Jeličić** | Objedinjeni README, detaljna API dokumentacija, završni demonstracijski protokol, read-only release-smoke skripta i njezini testovi. |
| **Ivan Galić i Arijana Radeljak — zajednički završni doprinos** | Završno usavršavanje frontenda i UX-a kroz sve uloge; standardizacija kartica, navigacije, tema, responzivnosti, paginacije, obrazaca i košarice; ciljane sanacije validacija, termina, sastojaka/alergena, sigurnosti narudžbi, rubnih slučajeva, datuma i drugih preostalih nedostataka. Uključuje objedinjavanje i usklađivanje dorada nastalih nakon prethodnih faza, ne zasebno dodijeljene F4 razvojne PR-ove. |

**Voditelj grupe i koordinator GitHub integracija:** Ivan Galić. Tijekom razvoja korišten je redoslijed **Issue → branch → commit/push → PR → pregled drugog člana → merge**.

---

## 🚀 Lokalno pokretanje — Windows CMD

### Preduvjeti

- **Node.js 22+**, npm 10+, Git i moderan preglednik (Chrome/Edge); za Playwright testove potreban je Chromium.
- **Docker Desktop + Docker Compose** ili zasebno dostupan PostgreSQL 17. Lokalni `docker-compose.yml` podiže bazu.
- Zasebne baze: **`mealsync`** (razvoj), **`mealsync_test`** (integracijski testovi), **`mealsync_e2e`** (Playwright). Ne smiju dijeliti isti DB URL.
- Vlastiti jaki **`JWT_SECRET`**; primjer iz `.env.example` namjerno ne prolazi validaciju.

### 1. Priprema okruženja

```cmd
cd /d "%USERPROFILE%\Napredne-Web-Tehnologije"
if not exist ".env" copy ".env.example" ".env"
notepad .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Kopiraj novo generiranu vrijednost u privatni `.env` kao `JWT_SECRET=` i provjeri `DATABASE_URL`, `TEST_DATABASE_URL`, `E2E_DATABASE_URL`, `CLIENT_URL` i `VITE_API_URL`. Prilagodi port ako tvoje lokalno PostgreSQL okruženje ne koristi `5432`. **Ne commitaj `.env`, tokene ili stvarne lozinke.**

### 2. Instalacija i baza

```cmd
npm ci
npm run db:up
npm run prisma:generate
npm run prisma:deploy
npm run dev
```

`prisma:deploy` primjenjuje nedostajuće migracije; na postojećoj bazi prije toga provjeri URL i sigurnosnu kopiju. Dockerov inicijalni SQL kreira `mealsync_test` i `mealsync_e2e` **samo pri prvom inicijaliziranju praznog volumena**. Za stariji volumen najprije popiši baze:

```cmd
docker compose exec db psql -U mealsync -d mealsync -lqt
```

Ako `mealsync_e2e` stvarno nedostaje, kreiraj **samo nju**, bez brisanja drugih baza:

```cmd
docker compose exec db psql -U mealsync -d mealsync -c "CREATE DATABASE mealsync_e2e;"
```

Analogno postupi s `mealsync_test` **samo ako nedostaje**. **Ne koristiti** `docker compose down -v`, `prisma migrate reset` ili reset postojeće razvojne/demo baze.

### 3. Opcionalni lokalni demonstracijski podaci

Nakon provjere da `DATABASE_URL` pokazuje na namijenjenu **lokalnu** bazu:

```cmd
set "DEMO_SEED_CONFIRM=LOCAL_ONLY"
npm run prisma:seed
set "DEMO_SEED_CONFIRM="
```

Seed je aditivan: ne briše postojeće narudžbe, korisnike ili lozinke. Za **novostvorene** lokalne račune: `customer@mealsync.local`, `manager@mealsync.local`, `kitchen@mealsync.local`, početna lozinka `MealSync123!`. Za ranije postojeće račune vrijede njihove stvarne lozinke. **Ne koristiti demo seed i te račune u produkciji.**

**Razvojne adrese:** frontend `http://localhost:5173`, backend `http://localhost:4000`, zdravlje procesa `http://localhost:4000/api/health`.

---

## 🧪 Testiranje i automatske provjere

| Naredba | Što provjerava |
|---|---|
| `npm run prisma:generate` | Generira Prisma Client prema aktualnoj shemi. |
| `npm run typecheck` | TypeScript provjere klijenta i servera. |
| `npm run build` | Produkcijski frontend i backend build. |
| `npm run test:unit` | Izolirani unit testovi. |
| `npm test` | Zaštićeni Vitest/Supertest testovi nad bazom **`mealsync_test`**. |
| `npx playwright install chromium` | Priprema Chromium preglednika za lokalni Playwright. |
| `npm run test:e2e` | Stvarni preglednički E2E nad zasebnom **`mealsync_e2e`** bazom. |
| `node --test scripts/release-smoke.test.mjs` | Test ispravnosti read-only release-smoke skripte. |
| `node scripts/release-smoke.mjs http://localhost:4000` | Brza nedestruktivna HTTP provjera pokrenute aplikacije. |

U jednom nizu, nakon ispravnog postavljanja testnih baza:

```cmd
npm run prisma:generate
npm run typecheck
npm run build
npm run test:unit
npm test
npx playwright install chromium
npm run test:e2e
node --test scripts/release-smoke.test.mjs
```

**Ne pokreći integracijske/E2E testove nad razvojnom ili produkcijskom bazom.** Test runneri provjeravaju nazive i razdvojenost URL-ova; ne zaobilazi njihove zaštite. Budući da E2E scenarij pripreme zahtijeva budući termin **istog zagrebačkog dana**, priprema namjerno odbija pokretanje približno 30 minuta prije ponoći; test treba pokrenuti ranije, ne zaobilaziti vremensko pravilo. GitHub Actions u `.github/workflows/quality.yml` koristi odvojene PostgreSQL servise, Node 22 i Ubuntu 24.04 radi kompatibilnosti preglednika te izvršava provjere na PR/push. Zelen raniji workflow ne znači automatski da je sljedeći PR provjeren — gledaj **run svojega commita**.

---

## 🌍 Produkcijska isporuka

Za objavu je pripremljena konfiguracija u **[`deploy/`](deploy/README_DEPLOY.md)**: **jedan Linux VPS**, Caddy HTTPS reverse proxy i statički React frontend, privatni Express/Socket.IO API, PostgreSQL 17, zasebni trajni volumeni za bazu, slike i TLS podatke. Jedna API instanca ujedno znači **jednu** instancu automatskog schedulera; horizontalno skaliranje nije dio trenutačne konfiguracije.

- **Konfiguracija:** stvarne domene, DNS, certifikati i tajne unose se privatno (`deploy/.env.production`), nikada u Git.
- **Migracije:** `prisma migrate deploy` bez resetiranja podataka. Ako postoje stare `imageData` fotografije, migracija ima zaštitni preduvjet — prvo ih treba sigurno izvesti i provjeriti, a ne zaobići SQL zaštitu.
- **Trajnost:** fotografije se spremaju na volumen preko `MEAL_IMAGE_DIR`, a baza na zaseban PostgreSQL volumen; provjeri preživljavanje restarta i sigurnosnu kopiju obaju.
- **Pozadinski poslovi:** lokalno je `CRON_ENABLED=false` dok se namjerno ne uključi; u produkciji je odgovornost operatera pokrenuti **samo jedan** kontrolirani scheduler.
- **Završna verifikacija:** HTTPS/WSS, tri korisničke uloge, REST/Socket.IO reconnect, prijava, slike nakon restarta, naručivanje i read-only smoke s druge mreže.

**Javni produkcijski URL:** nije potvrđen u dostavljenim izvornim datotekama; upisati ga tek nakon stvarnog deploymenta i provjera. Pripremljena konfiguracija **nije isto što i objavljena aplikacija**.

---

## 📚 Dokumentacija i demonstracija

- **[API dokumentacija](docs/API_REFERENCE.md)** — svaki implementirani REST endpoint, metode, uloge, query/tijelo, primjeri odgovora, statusi pogrešaka i Socket.IO događaji.
- **[Završna demonstracija i acceptance](docs/FINAL_DEMO_AND_ACCEPTANCE.md)** — zajednički scenariji i scenariji CUSTOMER/KITCHEN/MANAGER, negativni slučajevi, testovi, CI i produkcijska kontrolna lista.
- **[Produkcijski deployment vodič](deploy/README_DEPLOY.md)** — VPS, Caddy, Compose, konfiguracija, migracije, fotografije, backup i restart.
- **[GitHub Actions workflow](.github/workflows/quality.yml)** — automatska provjera kvalitete na PR-u i `main` grani.
- **[`docs/FAZA3_NAJAVA.md`](docs/FAZA3_NAJAVA.md)** — najava prethodne faze, **nije** aktualni status projekta.

### Brzi prikaz glavnog korisničkog toka

```text
MANAGER: obrok + sastojci + termin
             ↓
CUSTOMER: jelovnik → košarica → potvrda → moja narudžba
             ↓
KITCHEN: kuhinjski red → PREPARING → READY → PICKED_UP
             ↓
CUSTOMER: novi status + spremljena obavijest
             ↓
MANAGER: povijest narudžbi + dashboard kapaciteta i otpada
```

Sustav ne sadrži stvarna kartična plaćanja ni slanje fizičkih e-poruka; kanal `SIMULATED_EMAIL` predstavlja spreman zapis obavijesti. Pristup nije javno demonstracijski otvoren bez autorizacije. Za završni prikaz koristi lokalne račune ili sigurno dodijeljene račune objavljene instance.

---

## 🔀 GitHub suradnja i završni status

Razvoj je vođen kroz Issues, osobne grane, commitove, Pull Requestove i pregled drugih članova. Povijest je mjerodavna za autorstvo i tijek integracije.

**🍽️ MealSync · Grupa 3 · Napredne web tehnologije · FESB Split**