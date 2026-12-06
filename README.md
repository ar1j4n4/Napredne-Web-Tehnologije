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

## 🚀 Lokalno pokretanje

Preduvjeti su Node.js 22+, npm i Docker s podrškom za Docker Compose.

Kloniranje repozitorija:

```bash
git clone https://github.com/ar1j4n4/Napredne-Web-Tehnologije.git
cd Napredne-Web-Tehnologije
```

Priprema lokalne konfiguracije na Windowsu:

```cmd
copy .env.example .env
```

U `.env` potrebno je postaviti odgovarajuće lokalne konfiguracijske vrijednosti.

Instalacija ovisnosti i pokretanje baze:

```bash
npm ci
npm run db:up
```

Priprema Prisma Clienta i migracija:

```bash
npm run prisma:generate
npm run prisma:deploy
```

Pokretanje aplikacije:

```bash
npm run dev
```

**Frontend:** `http://localhost:5173`
**Backend:** `http://localhost:4000`

Dostupne funkcionalnosti ovise o trenutačno integriranim doprinosima na grani `main`.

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