# 🍽️ MealSync — dokumentacija REST API-ja

**Napredne web tehnologije · FESB Split · Grupa 3**
**Vrsta sučelja:** HTTP REST + Socket.IO · **Format:** JSON, osim JPEG slika i odgovora `204 No Content`
**Izvor:** `server/src/app.ts`, `server/src/routes/*.routes.ts`, povezani servisi i Prisma shema iz integriranog paketa MealSync F4; provjera konfiguracije CI-ja prema GitHub `main` nakon Tinova doprinosa.

Ovaj je dokument praktični opis **svih implementiranih HTTP ruta**: tko ih smije pozivati, koje podatke primaju, što vraćaju i koje pogreške treba očekivati.

## 1. Osnovna pravila API-ja

- **Razvojni API:** `http://localhost:4000`; sve HTTP rute počinju s `/api`. U produkciji se koriste isti putovi na konfiguriranoj HTTPS domeni.
- **Autentifikacija:** zaštićeni zahtjevi šalju `Authorization: Bearer <JWT>`. Token se dobiva registracijom ili prijavom; korisnikovu ulogu i postojanje na serveru provjerava backend.
- **Uloge:** `CUSTOMER` (kupac), `KITCHEN` (kuhinja), `MANAGER` (voditelj). Samo sakrivanje gumba u Reactu nije autorizacija.
- **Vremenska pravila:** poslovni datum i vrijeme preuzimanja računaju se u zoni `Europe/Zagreb`. Datum jelovnika je `YYYY-MM-DD`; termini u JSON-u koriste ISO datum-vrijeme u **UTC obliku s `Z`**, npr. `2026-12-22T10:00:00.000Z` (što je 11:00 u Zagrebu zimi). Trenutačni Zod `z.string().datetime()` **ne prihvaća** oblik `+01:00` bez zasebne opcije `offset: true`.
- **Polja datuma:** datum `2026-02-30` nije dopušten; validacija se radi i na serveru. Termini ne smiju biti u prošlosti, prelaziti u sljedeći zagrebački dan niti se preklapati s drugim nearhiviranim terminom (ni ako samo dijele graničnu minutu).
- **Brojevi:** `quantity`, `capacity`, `maxOrderSize`, `availablePortions` moraju biti brojevi, ne proizvoljni tekst. JSON sheme odbijaju nevaljane vrijednosti.
- **Paginacija:** na paginiranim popisima `page` je cijeli broj `1–100000`, `limit` `1–50`, oboje zadano `1` i `10`. Iznimka su obavijesti, gdje je `limit ≤ 10`. `GET /api/pickup-slots` nije paginiran.
- **Sortiranje i filtri:** opcije su definirane zasebno uz svaku rutu; ne postoji univerzalni parametar `sort` s istim vrijednostima za sve popise.

### 1.1. Standardni odgovor popisa

```json
{
  "items": ["... zapisi relevantnog tipa ..."],
  "meta": { "page": 1, "limit": 10, "total": 23, "pages": 3 }
}
```

`total` je broj svih zapisa nakon filtriranja, `pages = ceil(total / limit)`; kada nema rezultata, `items` je prazan, a `pages` može biti `0`. Javna ruta jelovnika dodatno vraća `date`; obavijesti dodatno vraćaju `unread`.

### 1.2. Statusi i format pogrešaka

| HTTP | Značenje u MealSyncu |
|---|---|
| `200 OK` | Uspješno čitanje ili ažuriranje; kod identičnog ponavljanja potvrde narudžbe također `200`. |
| `201 Created` | Novi korisnik, obrok, katalog zapis, termin ili narudžba. |
| `204 No Content` | Uspješno uklanjanje/arhiviranje bez JSON tijela. |
| `400 Bad Request` | Neispravan JSON, datum, query, raspon, pravilo valjanosti ili nedostajući/nevaljani `Idempotency-Key`. |
| `401 Unauthorized` | Nema valjanog JWT-a ili su netočni podaci za prijavu. |
| `403 Forbidden` | Korisnik je prijavljen, ali nema odgovarajuću ulogu. |
| `404 Not Found` | Zapis ne postoji, nije dostupan tom korisniku ili ne postoji ruta. |
| `409 Conflict` | Duplikat, već korišten resurs, nedopušten prijelaz stanja, konflikt kapaciteta/termina ili konkurentna izmjena. |
| `413 Payload Too Large` | JPEG premašuje dopuštenu veličinu. |
| `415 Unsupported Media Type` | Slika nije poslana kao `image/jpeg`. |
| `429 Too Many Requests` | Previše poziva prema autentifikacijskim rutama; može biti prisutan `Retry-After`. |
| `500 Internal Server Error` | Neočekivana pogreška poslužitelja. |

Primjer validacijske greške (konkretni sadržaj `details` ovisi o polju):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Podaci nisu ispravni.",
    "details": { "fieldErrors": { "date": ["Datum mora biti stvarni datum..."] } }
  }
}
```

Kod poslovnih grešaka može se vratiti, primjerice, `SLOT_FULL`, `MEAL_UNAVAILABLE`, `SLOT_OVERLAP`, `REFERENCE_IN_USE`, `INVALID_STATUS_TRANSITION`, `CONCURRENCY_CONFLICT`. Klijent treba provjeravati **HTTP status i `error.code`**, a ne parsirati hrvatski tekst poruke. Pojedine neuspjele Prisma operacije vraćaju generički `CONFLICT`/`NOT_FOUND`.

### 1.3. Podatkovni objekti koje vraćaju rute

| Tip | Važna polja i značenje |
|---|---|
| `User` | `id`, `name`, `email`, `role`; profil vraća i `createdAt`. **Nikada** ne vraća `passwordHash`. |
| `MealView` | `id`, `name`, `description`, `menuDate`, `availablePortions`, `active`, `ingredients[]`, `allergens[]`, `imageUrl`, vremenske oznake; manager popis dodaje `hasActiveOrders`. |
| `Ingredient` / `Allergen` | `id`, `name`, `createdAt`, `updatedAt`. |
| `PickupSlot` | `id`, `startAt`, `endAt`, `capacity`, `reservedOrders`, `maxOrderSize`, `open`, `archivedAt`; manager popis dodaje `hasActiveOrders`. |
| `Order` | `id`, `displayCode`, `status`, `totalQuantity`, `createdAt`, `updatedAt`, `pickupSlot`, `items`; detalj može sadržavati interne neosjetljive stupce definirane Prisma `include` upitom. |
| `OrderItem` | `id`, `mealId`, `quantity`, `mealNameSnapshot`; naziv je sačuvan u trenutku naručivanja. |
| `Notification` | `id`, `userId`, `type`, `message`, `channel`, `eventKey`, `readAt`, `createdAt`. |

**Napomena o kapacitetu:** `capacity` broji **broj narudžbi**, a ne zbroj porcija. `reservedOrders` prati zauzeta mjesta, dok `maxOrderSize` ograničava zbroj porcija u jednoj narudžbi. Raspoloživost samih porcija čuva se na obroku.

---

## 2. Javne rute — bez prijave

### `GET /api/health`

Provjerava odgovara li HTTP aplikacija. **Ne provjerava** dostupnost baze, Socket.IO veze ni produkcijsku spremnost.

- **Ulaz:** bez parametara i tijela.
- **Uspjeh:** `200`, `{"ok":true,"service":"mealsync-api"}`.
- **Primjena:** lokalni smoke test, provjera procesa nakon podizanja ili restarta.

### `GET /api/menu`

Dohvaća javni dnevni jelovnik. Vraća samo **aktivne i nearhivirane** obroke odabranog dana. U objektu obroka sastojci i alergeni dolaze kao popisi pridruženih zapisa, a `imageUrl` je `null` kada slike nema.

| Query | Zadano | Pravilo |
|---|---|---|
| `date` | Današnji datum u Zagrebu | Stvarni `YYYY-MM-DD`. |
| `page`, `limit` | `1`, `10` | Standardna paginacija. |
| `search` | prazno | Do 120 znakova; pretražuje naziv i opis, bez razlikovanja veličine slova. |
| `availableOnly` | `false` | `true` vraća samo obroke s `availablePortions > 0`. |
| `sort` | `name` | `name` (A–Ž), `name_desc` (Ž–A), `portions` (najviše porcija). |

- **Uspjeh:** `200`, `{"date":"2026-12-22","items":[MealView],"meta":{...}}`.
- **Greške:** `400` za nevaljani datum/parametar, `500` za serverski kvar.
- **Primjer:** `GET /api/menu?date=2026-12-22&availableOnly=true&sort=name&page=1&limit=10`.

### `GET /api/menu/:id/image`

Vraća fotografiju obroka spremljenu na datotečnom sustavu. To je binarni HTTP odgovor, a **ne** JSON ili base64 sadržaj.

- **Ulaz:** `:id` je ID obroka; opcionalni `?v=...` klijent koristi kao oznaku verzije URL-a radi osvježavanja slike (server ga ne obrađuje posebno).
- **Uspjeh:** `200`, `Content-Type: image/jpeg`, JPEG bajtovi; zaglavlje `Cache-Control: public, max-age=3600`.
- **Greška:** `404 IMAGE_NOT_FOUND` ako obrok nema sliku, arhiviran je ili datoteka nedostaje.

### `POST /api/auth/register`

Registracija **novoga CUSTOMER računa**. Role se ne smije proizvoljno zadavati iz browsera.

```json
{ "name": "Ana Horvat", "email": "ana@example.test", "password": "LokalnaLozinka123!" }
```

| Polje | Pravilo |
|---|---|
| `name` | Obavezno, 2–80 znakova nakon uklanjanja vanjskih razmaka. |
| `email` | Obavezno, valjana e-adresa do 254 znaka, normalizira se u mala slova. |
| `password` | Obavezno, 8–128 znakova i najviše 72 UTF-8 bajta. |

- **Uspjeh:** `201`, `{"token":"<JWT>","user":{"id":"...","name":"...","email":"...","role":"CUSTOMER"}}`.
- **Greške:** `400` nevaljan unos, `409 EMAIL_EXISTS`, `429 RATE_LIMITED`. Dodatna polja tijela nisu dopuštena.

### `POST /api/auth/login`

Prijava postojećeg računa (`CUSTOMER`, `KITCHEN` ili `MANAGER`).

```json
{ "email": "ana@example.test", "password": "LokalnaLozinka123!" }
```

- **Uspjeh:** `200`, isti oblik `{token,user}` kao pri registraciji.
- **Greške:** `400` nevaljan format, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`.
- **Sigurnosna napomena:** autentifikacijski router koristi ograničenje pokušaja prema IP adresi (zadano 10 zahtjeva u 15 minuta po procesu); ne računati na njega kao na distribuirani limiter za više instanci.

---

## 3. Zajedničke rute — bilo koja prijavljena uloga

Za sve sljedeće rute obavezan je JWT. API provjerava identitet i pristup **trenutačnom korisniku**.

### `GET /api/profile`

- **Svrha:** čitanje vlastitoga profila.
- **Ulaz:** samo `Authorization` zaglavlje.
- **Uspjeh:** `200`, `{"id":"...","name":"...","email":"...","role":"CUSTOMER","createdAt":"..."}`.
- **Greške:** `401`; nikad se ne vraća hash lozinke.

### `PATCH /api/profile`

- **Svrha:** promjena vlastitog imena i/ili e-adrese; uloga i lozinka se ne mijenjaju ovom rutom.
- **Tijelo:** barem jedno od `name` (2–80 znakova) i `email` (valjana adresa, do 254 znaka). Dodatna polja nisu dopuštena.
- **Primjer:** `{"name":"Ana H.","email":"ana.nova@example.test"}`.
- **Uspjeh:** `200`, osvježeni javni profil.
- **Greške:** `400` prazno/nevaljano tijelo, `409 CONFLICT` ako je e-adresa zauzeta, `401` bez tokena.

### `GET /api/notifications`

- **Svrha:** popis **samo vlastitih** trajno spremljenih obavijesti, najnovije prve.
- **Query:** `page` (1+), `limit` (1–10, zadano 10), `unreadOnly=true|false` (zadano `false`).
- **Uspjeh:** `200`, `{"items":[Notification],"unread":3,"meta":{"page":1,"limit":10,"total":12,"pages":2}}`.
- **Važno:** `unread` uvijek broji sve nepročitane obavijesti korisnika, čak i ako je `unreadOnly=false` ili je stranica druga.

### `PATCH /api/notifications/:id/read`

- **Svrha:** označavanje pojedine **vlastite** obavijesti pročitanom.
- **Tijelo:** nije potrebno. `:id` je ID obavijesti.
- **Uspjeh:** `200` s ažuriranim zapisom (`readAt` je postavljen); ponovljeni poziv ne stvara novu obavijest.
- **Greška:** `404 NOTIFICATION_NOT_FOUND` za nepostojeći ili tuđi ID; `401` bez tokena.

### `POST /api/notifications/read-all`

- **Svrha:** označavanje svih vlastitih nepročitanih obavijesti.
- **Tijelo:** nije potrebno.
- **Uspjeh:** `200`, `{"updated":3}` (koliko ih je ovaj poziv promijenio); drugi poziv može vratiti `0`.
- **Sigurnost:** tuđe obavijesti se ne mijenjaju.

---

## 4. CUSTOMER — jelovnik, termin, narudžbe

Za rute `/api/pickup-slots` i `/api/orders...` potreban je JWT korisnika `CUSTOMER`. `KITCHEN`/`MANAGER` ovdje dobivaju `403`; anonimni `401`.

### `GET /api/pickup-slots`

- **Svrha:** popis otvorenih, nearhiviranih i nepopunjenih termina ponuđenih pri naručivanju.
- **Ulaz:** nema query parametara za paginaciju.
- **Uspjeh:** `200`, **niz** `[PickupSlot, ...]`, sortiran od ranijeg prema kasnijem početku. Riječ je o nizu, ne `{items,meta}`.
- **Uvjeti:** nema već isteklih termina prema trenutnoj poslovnoj minuti; `reservedOrders < capacity`.
- **Važno:** server **ponovno** provjerava dostupnost pri potvrdi, jer se mjesto u međuvremenu može zauzeti.

### `POST /api/orders`

**Potvrda prednarudžbe** uz atomarnu rezervaciju mjesta i svih porcija. Neuspješan zahtjev ne smije ostaviti djelomičnu rezervaciju.

**Obavezna zaglavlja:**

```http
Authorization: Bearer <CUSTOMER_JWT>
Content-Type: application/json
Idempotency-Key: 3da2c82e-20b4-4d55-93e7-5ce5a3f19019
```

**Tijelo:**

```json
{
  "pickupSlotId": "<ID_TERMINA>",
  "items": [
    { "mealId": "<ID_OBROKA_1>", "quantity": 2 },
    { "mealId": "<ID_OBROKA_2>", "quantity": 1 }
  ]
}
```

- `pickupSlotId`: neprazan ID, do 128 znakova.
- `items`: 1–20 redaka; svaki `mealId` neprazan do 128 znakova, `quantity` cijeli broj 1–20. Poslovna logika zbraja ponovljene obroke i provjerava ukupnu veličinu prema `maxOrderSize`.
- `Idempotency-Key`: **obavezan**, 8–128 znakova iz skupa slova, znamenki, `.`, `_`, `:`, `-`. Isti ključ mora se čuvati pri mrežnom ponavljanju **iste** potvrde.

**Uspješan odgovor:**

- `201 Created`: nova narudžba (`Order`, s `pickupSlot` i `items`), `Idempotency-Replayed: false`.
- `200 OK`: već potvrđena identična narudžba za istog korisnika i ključ; vraća isti `id`, `Idempotency-Replayed: true`. Ne šalju se novi događaji kao da je nastala druga narudžba.

**Važna odbijanja:**

| Kod | Kada |
|---|---|
| `400 INVALID_IDEMPOTENCY_KEY` | Zaglavlje nedostaje ili ne odgovara formatu. |
| `400 VALIDATION_ERROR` | Prazna košarica, nevaljana količina ili oblik tijela. |
| `400 ORDER_TOO_LARGE` | Zbroj porcija prelazi `maxOrderSize` odabranog termina. |
| `404 SLOT_NOT_FOUND` / `MEAL_NOT_FOUND` | Termin ili obrok ne postoji. |
| `409 SLOT_CLOSED` / `SLOT_FULL` | Termin je zatvoren, arhiviran, istekao ili je popunjen. |
| `409 MEAL_SLOT_DATE_MISMATCH` | Obrok i termin nisu za isti zagrebački datum. |
| `409 MEAL_UNAVAILABLE` | Obrok nije aktivan ili nema traženi broj porcija. |
| `409 IDEMPOTENCY_KEY_REUSED` | Isti ključ ponovljen je s drugim sadržajem narudžbe. |
| `409 CONCURRENCY_CONFLICT` | Istodobni upis nije mogao biti sigurno dovršen. |
| `409 DAILY_ORDER_LIMIT` | Iscrpljen je broj raspoloživih dnevnih kodova narudžbe. |

Kapacitet termina broji narudžbe, a ne porcije. PostgreSQL transakcija i uvjetna ažuriranja sprječavaju da dva korisnika istodobno zauzmu posljednje mjesto ili porciju.

### `GET /api/orders`

- **Svrha:** popis narudžbi **prijavljenog kupca** (uključujući dovršene i otkazane).
- **Query:** `page`, `limit` (standardno), `search` (do 30 znakova, pretraga prikaznog koda `displayCode`), `status` (`CONFIRMED`, `PREPARING`, `READY`, `PICKED_UP`, `CANCELLED`, `NO_SHOW`), `sort=newest|oldest` (zadano `newest`).
- **Uspjeh:** `200`, `{"items":[Order],"meta":{...}}`; svaki zapis sadrži povezani termin i stavke.
- **Zaštita:** filtrira se po `userId` iz JWT-a, ne iz proizvoljnog query parametra.

### `GET /api/orders/:id`

- **Svrha:** pojedinačni detalj vlastite narudžbe.
- **Ulaz:** `:id` narudžbe.
- **Uspjeh:** `200` `Order` s `pickupSlot` i `items`.
- **Greška:** `404 ORDER_NOT_FOUND` za nepostojeću **ili tuđu** narudžbu, bez otkrivanja podataka drugog kupca.

### `POST /api/orders/:id/cancel`

- **Svrha:** otkazivanje vlastite narudžbe, samo dok je `CONFIRMED` **i prije početka termina**.
- **Tijelo:** nije potrebno; idempotency zaglavlje nije obavezno za ovu rutu.
- **Uspjeh:** `200` ažurirana narudžba sa statusom `CANCELLED`; pri ponavljanju već izvršenog otkazivanja vraća se postojeći rezultat i `Idempotency-Replayed: true`.
- **Učinak:** porcije i rezervirano mjesto vraćaju se **točno jednom**, u istoj transakciji. Nakon početka pripreme ili početka termina vraćanje nije dopušteno.
- **Greške:** `404 ORDER_NOT_FOUND` (tuđi/nepostojeći ID), `409 CANCEL_NOT_ALLOWED`, eventualni `409 CONCURRENCY_CONFLICT`.

---

## 5. KITCHEN — kuhinjski red i promjene statusa

Za obje rute potreban je JWT uloge `KITCHEN`.

### `GET /api/kitchen/orders`

- **Svrha:** aktivan red narudžbi; ne prikazuje završene `PICKED_UP`, `CANCELLED` ili `NO_SHOW`.
- **Query:** `page`, `limit`, `search` do 120 znakova (kod narudžbe ili ime kupca), `status=CONFIRMED|PREPARING|READY`, `pickupSlotId`, `sort=oldest|newest` (zadano `oldest`).
- **Uspjeh:** `200`, `{items,meta}`; stavke sadrže ime kupca, termin i obroke.
- **Greške:** `400` za nevaljan filter, `401/403` za pristup.

### `PATCH /api/kitchen/orders/:id/status`

- **Svrha:** dopuštena promjena stanja konkretne narudžbe.
- **Tijelo:** `{"status":"PREPARING"}` ili `READY`, `PICKED_UP`, `NO_SHOW` (strogo jedan od tih statusa).
- **Standardni slijed:** `CONFIRMED → PREPARING → READY → PICKED_UP` bez preskakanja stanja. `PREPARING` je dopušten tek na zagrebački dan preuzimanja; `PICKED_UP` ne smije biti prije početka termina. Status nakon isteka podliježe vremenskim provjerama.
- **`NO_SHOW`:** zasebno čuvana obrada nakon isteka, namijenjena nepreuzetoj narudžbi; ponavljanje ne smije stvarati dodatnu trajnu obavijest.
- **Uspjeh:** `200`, ažurirana narudžba; pri promjeni se šalju relevantni Socket.IO signali.
- **Greške:** `400` nevaljan status, `404` narudžba ne postoji, `409 INVALID_STATUS_TRANSITION` ili vremenski/konkurentni konflikt.

---

## 6. MANAGER — ponuda obroka i fotografije

Sve `/api/manager/...` rute zahtijevaju ulogu `MANAGER`. Obroci se arhiviraju umjesto brisanja povijesti narudžbi.

### `GET /api/manager/meals`

- **Svrha:** filtrirani popis **nearhiviranih** obroka za uređivanje.
- **Query:** `page`, `limit`, `search` (naziv/opis, ≤120 znakova), `date=YYYY-MM-DD`, `active=true|false`, `sort=newest|oldest|name|portions` (zadano `newest`).
- **Uspjeh:** `200`, `{items:[MealView + hasActiveOrders],meta}`. `hasActiveOrders` služi za pravilan prikaz dopuštenih akcija.

### `POST /api/manager/meals`

- **Svrha:** stvaranje obroka s povezanim sastojcima i opcionalnim alergenima.
- **Tijelo:**

```json
{
  "name": "Pileći rižoto",
  "description": "Rižoto s piletinom i povrćem.",
  "menuDate": "2026-12-22",
  "availablePortions": 20,
  "active": true,
  "ingredientIds": ["<ID_RIZE>", "<ID_PILETINE>"],
  "allergenIds": []
}
```

- `name`: 2–120 znakova; `description`: 2–500 znakova; `availablePortions`: cijeli broj `0–10000`; `active` je boolean (zadano `true`).
- `ingredientIds`: **1–100** ID-ova, bez ponavljanja unutar tog niza; `allergenIds`: **0–100** ID-ova, također bez duplikata; alergeni nisu obavezni. Isti sastojak smije se pojaviti u različitim obrocima.
- **Uspjeh:** `201` `MealView`.
- **Greške:** `400` nevaljani podaci, 409 za relacijski/konkurentni problem kada je primjenjivo.

### `PUT /api/manager/meals/:id`

- **Svrha:** uređivanje obroka uz zaštitu od zastarjele količine i povijesti aktivnih narudžbi.
- **Tijelo:** sva polja kao pri `POST`, **uz obavezni** `expectedAvailablePortions` (cijeli broj `0–10000`) — količina koju je korisnik vidio prije uređivanja.
- **Uspjeh:** `200` osvježeni `MealView`.
- **Greške:** `400` nevaljano polje, `404 MEAL_NOT_FOUND`, `409` kada su podaci u međuvremenu promijenjeni ili poslovna pravila ne dopuštaju izmjenu (npr. aktivne narudžbe). Ne preskakati optimistic-concurrency provjeru.

### `PUT /api/manager/meals/:id/image`

- **Svrha:** dodavanje/zamjena JPEG fotografije konkretnog nearhiviranog obroka.
- **Tijelo:** **sirovi binarni JPEG** (`Content-Type: image/jpeg`), **najviše 4 MiB**; nije JSON ni `multipart/form-data`.
- **Uspjeh:** `200`, `{"imageUrl":"/api/menu/<ID>/image?v=..."}`. Datoteka se sprema izvan baze, u konfiguriranu mapu/volumen, a baza čuva naziv datoteke i oznaku ažuriranja.
- **Greške:** `400 INVALID_JPEG` za nevaljan JPEG potpis/sadržaj, `404 MEAL_NOT_FOUND`, `409 MEAL_CHANGED`, `413 IMAGE_TOO_LARGE`, `415 INVALID_IMAGE_TYPE`.
- **Napomena:** prije produkcijske migracije starih `imageData` redaka treba provesti siguran prijenos; postojeća SQL zaštita ne dopušta njihov tihi gubitak.

### `DELETE /api/manager/meals/:id`

- **Svrha:** soft-delete, tj. **arhiviranje** obroka i uklanjanje iz javne ponude; ne briše povijest.
- **Uspjeh:** `204`, bez tijela.
- **Greške:** `404 MEAL_NOT_FOUND`, `409 MEAL_IN_USE` ako postoje aktivne narudžbe; ponovni poziv za već arhivirani zapis ne čini destruktivnu operaciju.

---

## 7. MANAGER — katalog sastojaka i alergena

API koristi dvije paralelne skupine CRUD ruta. **Svaka metoda i putanja navedena je zasebno** zbog lakšeg testiranja.

### Sastojci (`/api/manager/ingredients`)

| Metoda i putanja | Namjena, ulaz | Uspjeh | Najvažnije odbijanje |
|---|---|---|---|
| `GET /api/manager/ingredients` | Čita sve sastojke, poredane po nazivu; bez tijela. | `200` niz `Ingredient[]`. | `401/403`. |
| `POST /api/manager/ingredients` | Novi sastojak: `{"name":"Piletina"}`. | `201` novi zapis. | `400` naziv 2–80 znakova; `409` već postoji. |
| `PUT /api/manager/ingredients/:id` | Promjena naziva: `{"name":"Pileća prsa"}`. | `200` ažuriran zapis. | `404`; `409 REFERENCE_IN_USE` pri promjeni naziva s aktivnim narudžbama. |
| `DELETE /api/manager/ingredients/:id` | Uklanjanje nekorištenog sastojka. | `204` bez tijela. | `404`; `409 REFERENCE_IN_USE` ako ga koristi **bilo koji** postojeći obrok. |

### Alergeni (`/api/manager/allergens`)

| Metoda i putanja | Namjena, ulaz | Uspjeh | Najvažnije odbijanje |
|---|---|---|---|
| `GET /api/manager/allergens` | Čita sve alergene po nazivu. | `200` niz `Allergen[]`. | `401/403`. |
| `POST /api/manager/allergens` | Novi alergen: `{"name":"Gluten"}`. | `201` novi zapis. | `400` naziv 2–80 znakova; `409` već postoji. |
| `PUT /api/manager/allergens/:id` | Promjena naziva: `{"name":"Mliječni proizvodi"}`. | `200` ažuriran zapis. | `404`; `409 REFERENCE_IN_USE` kod aktivnih narudžbi. |
| `DELETE /api/manager/allergens/:id` | Uklanjanje nekorištenog alergena. | `204` bez tijela. | `404`; `409 REFERENCE_IN_USE` ako se koristi u postojećem obroku. |

Za obje skupine zahtjeva tijelo prihvaća **samo** `name`, s uklonjenim vanjskim razmacima, duljine **2–80** znakova. Kod uređivanja aktivno korištenog naziva dopušten je nepromijenjen naziv, ali ne i stvarna promjena koja bi narušila povijesnu interpretaciju aktivnih narudžbi.

---

## 8. MANAGER — termini preuzimanja

### `GET /api/manager/slots`

- **Svrha:** nearhivirani termini (uključuje otvorene i zatvorene), s podatkom `hasActiveOrders`.
- **Query:** `page`, `limit`, `search=YYYY-MM-DD` (datum termina u Zagrebu), `open=true|false`, `sort=newest|oldest` (zadano `newest`).
- **Uspjeh:** `200`, `{items:[PickupSlot + hasActiveOrders],meta}`.
- **Greška:** `400` za nevaljan datum pretrage, `401/403` za pristup.

### `POST /api/manager/slots`

- **Svrha:** novi termin preuzimanja.
- **Tijelo:**

```json
{
  "startAt": "2026-12-22T10:00:00.000Z",
  "endAt": "2026-12-22T10:30:00.000Z",
  "capacity": 8,
  "maxOrderSize": 5,
  "open": true
}
```

- `startAt` i `endAt`: ISO vrijeme u UTC obliku sa slovom `Z`; završetak mora biti nakon početka, u **istom** poslovnom danu.
- Oba vremena moraju biti u punim minutama, bez sekundi i milisekundi; novi termin mora biti u budućnosti.
- `capacity`: cijeli broj `1–500`, `maxOrderSize`: cijeli broj `1–50`, `open`: boolean (zadano `true`).
- **Uspjeh:** `201` novi `PickupSlot`.
- **Greške:** `400` nevaljana preciznost ili prošlo vrijeme, `409 SLOT_OVERLAP` za preklapanje s nearhiviranim terminom. Baza dodatno štiti integritet termina.

### `PUT /api/manager/slots/:id`

- **Svrha:** potpuna izmjena termina istim oblikom kao `POST`.
- **Uspjeh:** `200` ažurirani `PickupSlot`.
- **Ograničenja:** završen/arhiviran termin ne mijenja se; `capacity` ne može pasti ispod `reservedOrders`. Kada postoji **bilo kakva povijest narudžbi** za termin, vrijeme i `maxOrderSize` ne smiju se mijenjati, čak i ako je narudžba završena/otkazana. Novi raspon ne smije se preklapati.
- **Greške:** `404`, `409 SLOT_IN_USE`, `SLOT_CAPACITY_BELOW_RESERVED`, `SLOT_FINISHED`, `SLOT_ARCHIVED`, `SLOT_OVERLAP`, `CONCURRENCY_CONFLICT`.

### `DELETE /api/manager/slots/:id`

- **Svrha:** sigurno arhiviranje termina; postavlja `archivedAt` i `open=false`.
- **Uspjeh:** `204`, bez tijela.
- **Ograničenja:** nije dopušteno dok postoje **aktivne** narudžbe (`CONFIRMED`, `PREPARING`, `READY`). Povijesne narudžbe ne nestaju.
- **Greške:** `404 NOT_FOUND`, `409 SLOT_IN_USE` ili konkurentni konflikt.

---

## 9. MANAGER — povijest svih narudžbi

### `GET /api/manager/orders`

- **Svrha:** pregled narudžbi svih kupaca, uključujući završene, otkazane i nepreuzete.
- **Query:** standardni `page`, `limit`; `search` do 120 znakova (prikazni kod, ime ili e-adresa kupca); `status` jedan od šest `OrderStatus`; `from` i `to` stvarni datumi `YYYY-MM-DD`; `sort=newest|oldest` (zadano `newest`).
- **Datumsko filtriranje:** `from` i `to` odnose se na **datum kreiranja narudžbe** u zoni `Europe/Zagreb`; moguće je zadati samo jednu granicu; ako su obje zadane, `from ≤ to`.
- **Uspjeh:** `200`, `{items,meta}` s javnim `displayCode`, statusom, porukama o stavkama, kupcem (`id,name,email`) i početkom termina.
- **Greške:** `400` za nevaljani raspon/status, `401/403` za neovlašten pristup.
- **Primjer:** `GET /api/manager/orders?status=READY&from=2026-12-21&to=2026-12-22&sort=newest&page=1`.

---

## 10. Ulogom uvjetovan dashboard

### `GET /api/dashboard`

Dostupan **samo `MANAGER` i `KITCHEN`** ulogama. Sadržaj odgovora namjerno se razlikuje po ulozi; ne smije se pretpostaviti jedan zajednički oblik.

- **Query:** bez datuma ili **oba** `from=YYYY-MM-DD&to=YYYY-MM-DD` s `from ≤ to`. Jedan datum bez drugoga vraća `400`.
- **Datum u periodu:** filter se odnosi na zagrebački dan **početka termina preuzimanja**, ne na vrijeme nastanka narudžbe. Bez filtera pregled kapaciteta odnosi se na relevantne buduće otvorene termine, dok agregati narudžbi obrađuju sav odabrani skup definiran upitom.
- **Greške:** `400 VALIDATION_ERROR`, `401/403`.

**Odgovor MANAGER (skraćeni primjer strukture):**

```json
{
  "role": "MANAGER",
  "scope": "ALL",
  "period": null,
  "capacity": { "total": 20, "reserved": 8, "free": 12 },
  "slots": [{ "id": "...", "capacity": 8, "reservedOrders": 3, "free": 5 }],
  "orders": {
    "CONFIRMED": { "count": 2, "portions": 4 },
    "PREPARING": { "count": 1, "portions": 2 },
    "READY": { "count": 1, "portions": 2 },
    "PICKED_UP": { "count": 4, "portions": 6 },
    "CANCELLED": { "count": 1, "portions": 1 },
    "NO_SHOW": { "count": 2, "portions": 3 }
  },
  "waste": {
    "pickedUpPortions": 6,
    "noShowPortions": 3,
    "pickedUpPercent": 67,
    "noShowPercent": 33
  }
}
```

Brojke su samo **ilustrativne**. `free` ne računa zatvorena/arhivirana/istekla mjesta kao dostupna. Postoci otpada računaju se iz **preuzetih i nepreuzetih porcija**, ne iz broja zahtjeva.

**Odgovor KITCHEN (skraćeni primjer strukture):**

```json
{
  "role": "KITCHEN",
  "scope": "OPERATIONS",
  "period": null,
  "operational": {
    "confirmed": { "count": 2, "portions": 4 },
    "preparing": { "count": 1, "portions": 2 },
    "ready": { "count": 1, "portions": 2 },
    "activePortions": 8,
    "slots": [{ "id": "...", "startAt": "...", "endAt": "...", "free": 5 }]
  }
}
```

Kuhinja ne dobiva managerski `capacity`, `waste` ni detaljnu povijesnu metriku. API time provodi odvajanje podataka prema ulozi, ne samo različiti raspored React kartica.

---

## 11. Socket.IO — događaji u stvarnom vremenu

Socket.IO **nije REST ruta**. Klijent se spaja na isti API host i šalje JWT u autentifikaciji veze, npr. `io(API_URL, {auth:{token}})`.

| Događaj | Namjena |
|---|---|
| `session:ready` | Server potvrđuje autoriziranu vezu i vraća aktualnu ulogu. |
| `order:updated` | Signal da se narudžba promijenila; relevantne stranice potom čitaju aktualne REST podatke. |
| `notification:new` | Signal novoj spremljenoj obavijesti. |
| `slots:changed` | Signal promjeni termina, ponajprije managerskom prikazu. |

Privatne sobe `user:<id>`, `role:KITCHEN` i `role:MANAGER` određuje server nakon provjere JWT-a i **trenutačne uloge u bazi**. Klijent ne određuje tuđu sobu. Pri prekidu/povratku veze React osvježava REST podatke, jer propušteni Socket.IO događaj nije trajan zapis. Trajne obavijesti čuvaju se u PostgreSQL bazi.

---

## 12. Primjeri provjere API-ja

### 12.1. Javni health i jelovnik (Windows CMD)

```cmd
curl.exe -i http://localhost:4000/api/health
curl.exe -i "http://localhost:4000/api/menu?page=1&limit=2&availableOnly=true"
```

Očekuje se `200`. Ako je jelovnik za aktualni datum prazan, to **nije** automatski kvar: odgovor može sadržavati prazan `items`.

### 12.2. Prijava i profil

```http
POST /api/auth/login HTTP/1.1
Content-Type: application/json

{"email":"customer@mealsync.local","password":"<LOKALNA_LOZINKA>"}
```

Odgovor je `{token,user}`. Dobiveni JWT šalje se na `GET /api/profile`. Lokalni demo korisnik postoji **samo ako ga je seed stvorio**; seed nikada ne mijenja lozinku već postojećeg korisnika.

### 12.3. Jednokratna potvrda i ponavljanje

```http
POST /api/orders HTTP/1.1
Authorization: Bearer <CUSTOMER_JWT>
Content-Type: application/json
Idempotency-Key: 3da2c82e-20b4-4d55-93e7-5ce5a3f19019

{"pickupSlotId":"<SLOT_ID>","items":[{"mealId":"<MEAL_ID>","quantity":1}]}
```

Prvi valjani zahtjev vraća `201`; isti korisnik + isti ključ + isti sadržaj vraćaju `200` sa **istim** ID-om. Ako se uz isti ključ promijeni količina ili termin, očekuje se `409`.

### 12.4. Automatski, nepromjenjivi produkcijski smoke

```cmd
node --test scripts/release-smoke.test.mjs
node scripts/release-smoke.mjs http://localhost:4000
```

Za javnu instancu koristi `https://STVARNA_DOMENA` (nikad izmišljenu URL adresu). Skripta provjerava liveness, javni jelovnik i osnovne `401`; uz zasebno postavljene varijable `SMOKE_CUSTOMER_EMAIL`/`PASSWORD`, `SMOKE_KITCHEN_*`, `SMOKE_MANAGER_*` provjerava i odabrane autentificirane rute. **Skripta ne mijenja bazu**, ne potvrđuje novu narudžbu i ne dokazuje sama cijeli E2E tok.

## 13. Granice dokumentacije i održavanje

- Ovdje su popisane sve HTTP metode i rute registrirane u `createApp()` te implementirane u pojedinim routerima. Za precizan tip neobičnog polja izvan prikazanih primjera mjerodavan je odgovarajući Zod model u izvornom kodu.
- API namjerno ne implementira kartična plaćanja, slanje stvarne e-pošte ni OpenAPI generator. Simulirana e-pošta znači **zapis obavijesti**, ne slanje poruke.
- Svaka promjena endpointa ili sheme treba ažurirati ovu referencu i odgovarajuće API/integracijske testove.
- Puni demonstracijski scenariji, negativni testovi, GitHub CI i provjera javnog deploymenta opisani su u [FINAL_DEMO_AND_ACCEPTANCE.md](FINAL_DEMO_AND_ACCEPTANCE.md). Siguran lokalni setup nalazi se u korijenskom [README.md](../README.md).

**MealSync · Grupa 3 · Napredne web tehnologije · FESB Split**
