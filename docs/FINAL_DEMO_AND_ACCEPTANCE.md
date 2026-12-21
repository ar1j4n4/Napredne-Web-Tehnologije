# ✅ MealSync — završna demonstracija i provjera prihvaćanja

**Napredne web tehnologije · FESB Split · Grupa 3**
**Namjena:** praktičan protokol kojim tim pokazuje rad aplikacije, prava pristupa i napredna poslovna pravila, a zatim bilježi stvarne rezultate provjera.

Dokument je organiziran po **zajedničkim funkcionalnostima** i trima ulogama. Nije potrebno izvoditi desetke nepovezanih demonstracija: dovoljno je nekoliko dosljednih scenarija koji zajedno pokažu cijeli tok. Upute za pokretanje su u [README.md](../README.md), a svi HTTP ugovori u [API_REFERENCE.md](API_REFERENCE.md).

> **Važno:** implementiran kod, prolazak CI-ja i javna dostupnost nisu ista stvar. Kao `PASS` smije se upisati samo provjera koja je stvarno izvršena u navedenom okruženju. Dovršen kod Faze 4 ne dokazuje automatski produkcijski deployment.

## 1. Priprema demonstracije

### 1.1. Sigurno okruženje

Koristi vlastitu **lokalnu demo/razvojnu** bazu, nikada produkcijsku. Prije pripreme provjeri da `DATABASE_URL`, `TEST_DATABASE_URL` i `E2E_DATABASE_URL` ne pokazuju na istu bazu. Standardni nazivi su `mealsync`, `mealsync_test` i `mealsync_e2e`; stvarni host i port ovise o lokalnom Dockeru. Ne koristi `docker compose down -v`, `prisma migrate reset` ni brisanje zajedničkih podataka za potrebe demonstracije.

Preduvjeti: Node.js 22+, npm 10+, Docker/PostgreSQL 17, ispravan lokalni `.env` s vlastitim `JWT_SECRET`. Ako baza već postoji, nemoj je ponovno inicijalizirati. Podizanje (Windows CMD, iz korijena repozitorija):

```cmd
npm ci
npm run db:up
npm run prisma:generate
npm run prisma:deploy
npm run dev
```

Za **izričito dopušten lokalni seed** (samo nakon provjere odabrane baze):

```cmd
set "DEMO_SEED_CONFIRM=LOCAL_ONLY"
npm run prisma:seed
set "DEMO_SEED_CONFIRM="
```

Seed je aditivan: ne mijenja lozinke postojećih korisnika i ne vraća potrošene porcije. Ako su korisnici tek stvoreni seed skriptom, lokalni računi su `customer@mealsync.local`, `kitchen@mealsync.local` i `manager@mealsync.local`, s inicijalnom lozinkom `MealSync123!`. Ako već postoje, prijavi se njihovim **stvarnim** lokalnim lozinkama. Ti podaci ne smiju biti aktivni na javnoj produkciji.

### 1.2. Priprema demonstracijskih podataka

Za glavni prikaz pripremi:

1. Jedan **današnji** aktivan obrok koji ima barem jedan sastojak i dovoljno porcija; alergeni mogu biti prazni ili popunjeni.
2. Jedan **današnji** otvoren termin čiji početak još nije nastupio, s barem jednim slobodnim mjestom i `maxOrderSize` većim ili jednakim broju porcija u košarici.
3. Tri prijave: CUSTOMER, KITCHEN i MANAGER. Po mogućnosti otvori tri zasebna profila/anonimna prozora preglednika, kako se tokeni i uloge ne bi miješali.
4. Zabilježi ID obroka i termina te kasnije `displayCode` i ID narudžbe. **Ne zapisuj JWT i lozinke u PR, Issue, snimke zaslona ili javnu dokumentaciju.**

**Zašto današnji termin?** Kuhinja smije pokrenuti pripremu tek na zagrebački dan preuzimanja. Ne koristi sutrašnji termin za demonstraciju prelaska `CONFIRMED → PREPARING`. Test s terminom koji je već počeo zahtijeva drukčije očekivanje otkazivanja i preuzimanja.

### 1.3. Brza provjera dostupnosti prije prikaza

| Provjera | Kako | Očekivano |
|---|---|---|
| React frontend | Otvori `http://localhost:5173/menu`. | Javna stranica se prikazuje bez prijave. |
| Express | Otvori `http://localhost:4000/api/health`. | `200`, `ok:true`, `service:"mealsync-api"`. |
| Baza / jelovnik | Učitaj današnji jelovnik. | Valjan odgovor s `items` i `meta`; prazan dan nije greška. |
| Prijava | Prijavi CUSTOMER račun. | Sesija je aktivna; zaštićene stranice dostupne prema ulozi. |
| Socket.IO | Otvori narudžbe u jednom i kuhinju u drugom profilu. | Nema trajne pogreške autentifikacije realtime veze. |

---

## 2. Zajedničke funkcionalnosti — sve uloge i gosti

### Scenarij Z1 — javni jelovnik i pregled ponude

**Stranica:** `/menu` · **Tko:** gost, CUSTOMER, KITCHEN i MANAGER.

1. Otvori javni jelovnik bez prijave. Datum se prikazuje u hrvatskom formatu, a obroci učitavaju iz API-ja.
2. Odaberi konkretan **postojeći** datum; provjeri naziv, opis, raspoložive porcije, sastojke, alergene i fotografiju ako postoji.
3. Upiši dio naziva u pretragu, promijeni sortiranje i uključi „Samo dostupni obroci”. Provjeri promjenu rezultata i broja stavki.
4. Ako ima više rezultata nego `limit`, promijeni stranicu i provjeri prikaz `Stranica ... / ... · Ukupno ...`.
5. Pokušaj nevaljani datum na API-ju (`GET /api/menu?date=2026-02-30`) i pokaži `400 VALIDATION_ERROR`.
6. Kao gost provjeri da pregled ostaje javan, ali da dodavanje/potvrda prednarudžbe zahtijeva prijavu i ulogu CUSTOMER.

**Očekivano:** pretraga, filtri i paginacija rade na serveru, sadržaj dolazi iz PostgreSQL baze. Učitavanje novih rezultata ne bi trebalo nepotrebno vraćati stranicu na vrh zbog privremenog brisanja liste.

### Scenarij Z2 — profil, navigacija, tema i mobilni prikaz

**Stranice:** `/profile`, glavna navigacija · **Tko:** sve prijavljene uloge.

1. Prijavi se, otvori profil i promijeni ime ili e-adresu. Osvježi stranicu te potvrdi da je promjena spremljena. Ne testirati promjenu uloge jer nije dio profila.
2. Prebaci light/dark temu ikonom uz MealSync; prijeđi na drugu stranicu i osvježi preglednik. Tema treba ostati odabrana.
3. Na desktopu prijeđi preko stavki glavne navigacije; jedna animirana trakica prati poveznicu, a „Odjava” je zaseban gumb.
4. U Chrome/Edge DevTools postavi širinu **650 px**: stavke se prenose u hamburger izbornik; tri crte mijenjaju se u X, a pozadina se otvara slijeva nadesno.
5. Provjeri zatvaranje klikom na poveznicu, tipkom Escape i pri promjeni širine na 651 px. Na 390/320 px ne smije nastati neželjeni horizontalni overflow cijele stranice.
6. Na mobilnom prikazu paginacija prikazuje **Prethodna / Sljedeća** u prvom redu, a `Stranica` i `Ukupno` ispod njih.
7. Ponovi kratko s manager i customer sekundarnim poveznicama u hamburgeru. Pristupne role se ne smiju promijeniti zbog responzivnosti.

**Očekivano:** isti navigacijski sustav u obje teme, dostupnost tipkovnicom i očuvana poslovna autorizacija.

### Scenarij Z3 — pristupne kontrole

1. Bez JWT-a pozovi `GET /api/profile` i `GET /api/kitchen/orders` → `401`.
2. S CUSTOMER JWT-om pozovi `GET /api/manager/meals` → `403`.
3. S CUSTOMER JWT-om pozovi `GET /api/kitchen/orders` → `403`.
4. Pokušaj `GET /api/orders/:id` s ID-om drugog kupca → `404`, bez tuđih podataka.
5. U Reactu otvori nedopušten URL ručno. Frontend može preusmjeriti korisnika; stvarnu zaštitu dokazuje HTTP status servera.

**Očekivano:** token potvrđuje identitet, backend provjerava ulogu i vlasništvo; pogrešan URL ne može zaobići pravila.

---

## 3. CUSTOMER — od jelovnika do prednarudžbe

### Scenarij C1 — potpuna prednarudžba

**Glavni zajednički scenarij, povezujemo ga kasnije s kuhinjom i obavijestima.**

1. Prijavi CUSTOMER račun i otvori `/menu` na dan za koji postoji otvoren termin.
2. Odaberi obrok, provjeri porcije/sastojke/alergene i dodaj ga u košaricu. Možeš dodati drugi obrok **istoga datuma**.
3. Otvori `/cart`: svaka stavka ima minijaturu ili zamjensku oznaku, naziv, kontrolu „Količina” i gumb „Ukloni”.
4. Povećaj/smanji broj porcija unutar dopuštenog limita. Provjeri ukupnu količinu.
5. Izaberi kompatibilan termin. Košarica ne smije nuditi termin drugog dana ili s prekoračenim `maxOrderSize` kao valjan izbor za potvrdu.
6. Klikni „Potvrdi prednarudžbu” **samo jednom** i zabilježi `displayCode`.
7. Otvori `/orders`, pronađi novu narudžbu (`CONFIRMED`) i detalje termina/stavki. Osvježi stranicu: narudžba ostaje spremljena u bazi, nije samo lokalno Redux stanje.
8. Otvori `/notifications` i pokaži spremljenu obavijest o potvrdi narudžbe. Označi jednu pročitanom, zatim po potrebi „Označi sve pročitanima”.

**Očekivano:** nastala je **jedna** narudžba, `reservedOrders` se povećao za jedan, porcije su umanjene za stvarno naručene količine. Potvrda stvara trajne zapise o obavijesti; simulirana e-pošta je zapis u bazi, ne stvarna poruka.

### Scenarij C2 — sigurno ponavljanje potvrde i konflikt

Dio se pokazuje preko **lokalnog API klijenta/Supertest testa**, ne nasumičnim ponavljanjem klika u aplikaciji. Koristi odvojene testne podatke, a ne tuđe postojeće narudžbe.

| Zahtjev | Očekivani rezultat |
|---|---|
| `POST /api/orders` **bez** `Idempotency-Key` | `400 INVALID_IDEMPOTENCY_KEY`, bez novog zapisa. |
| Prvi valjan zahtjev s novim ključem | `201 Created`, nova narudžba. |
| Isti korisnik, **isti ključ i isti sadržaj** | `200 OK`, `Idempotency-Replayed: true`, **isti** `id`, bez nove rezervacije. |
| Isti ključ, ali promijenjena količina/termin | `409 IDEMPOTENCY_KEY_REUSED`. |
| Previše porcija ili puni termin | Kontrolirana greška, bez djelomično zauzetog mjesta. |

**Zašto ovo testiramo?** Ako veza pukne nakon upisa narudžbe, ponovno slanje istoga zahtjeva ne smije proizvesti drugu narudžbu.

### Scenarij C3 — dopušteno i zabranjeno otkazivanje

1. Pripremi zasebnu `CONFIRMED` narudžbu za termin koji još nije počeo.
2. U `/orders` odaberi „Otkaži”, potvrdi `CANCELLED`. Provjeri da se mjesto i porcije vraćaju **točno jednom**.
3. Pokušaj isti zahtjev otkazivanja opet → isti već otkazani rezultat, bez drugog povrata resursa.
4. U drugom **kontroliranom testnom primjeru**, nakon prelaska u `PREPARING`, pokušaj otkazivanje → `409 CANCEL_NOT_ALLOWED`.
5. Pokušaj otkazati narudžbu nakon početka termina → odbijanje prema poslovnom pravilu.

**Očekivano:** broj mjesta i porcija se ne može uvećavati dvostrukim otkazivanjem.

---

## 4. KITCHEN — interaktivni red i stvarni statusi

### Scenarij K1 — preuzimanje narudžbe iz CUSTOMER scenarija

1. U drugom profilu preglednika prijavi `KITCHEN` i otvori `/kitchen`.
2. Pronađi `displayCode` iz C1. Provjeri prikaz kupca, naručenih stavki, količine i termina.
3. U **istom zagrebačkom danu preuzimanja** promijeni status `CONFIRMED → PREPARING`, zatim `PREPARING → READY`.
4. U CUSTOMER profilu promatraj `/orders` i `/notifications`. Provjeri da promjena stigne putem Socket.IO signala i naknadnog REST osvježavanja.
5. Namjerno prekini mrežnu vezu ili osvježi korisničku stranicu, zatim se ponovno poveži. Aktualni status mora odgovarati bazi, bez oslanjanja na propuštene socket događaje.
6. Ako početak termina **još nije** nastupio, pokušaj prijevremeni `PICKED_UP` u kontroliranom testu → `409`.
7. Kada vrijeme stvarno dopusti, prijelaz `READY → PICKED_UP` mora uspjeti. Nakon toga narudžba više nije u aktivnom kuhinjskom redu.

**Očekivano:** nije dopušteno preskakanje statusa, statusi se ne mogu promijeniti mimo vremenskih pravila, a dvije role vide dosljedne podatke.

### Scenarij K2 — filtri, redoslijed i pristupačnost kuhinje

1. Pretraži narudžbe po prikaznom kodu ili imenu kupca.
2. Filtriraj po statusu `CONFIRMED`, `PREPARING`, `READY`; promijeni sortiranje.
3. Na malom zaslonu provjeri vodoravno pomicanje tablice **unutar kontejnera**, bez širenja cijele stranice.
4. Prikaži standardnu paginaciju i položaj gumba „Osvježi” iznad narudžbi.
5. U `/dashboard` kao KITCHEN prikaži **operativni** pregled (`scope: OPERATIONS`) — ne puni managerski dashboard.

**Očekivano:** kuhinjski popis sadrži samo aktivne narudžbe; završene ne ostaju u redu, a kuhinja ne dobiva managerske metrike otpada.

---

## 5. MANAGER — ponuda, katalog, termini i analitika

### Scenarij M1 — katalog i obroci

1. Prijavi MANAGER i otvori `/manager/catalog`.
2. Dodaj sastojak i (po potrebi) alergen. Uredi naziv nekorištenog zapisa. Prikaži poruku pogreške za nedopušten duplikat.
3. Otvori `/manager/meals`. Dodaj obrok s nazivom, opisom, datumom, brojem porcija, oznakom aktivno i **barem jednim sastojkom**.
4. Provjeri da obrok smije imati **nula alergena**, ali ne smije imati **nula sastojaka** ni ponovljene ID-ove sastojaka u istom zahtjevu.
5. Pošalji JPG/JPEG do 4 MiB; provjeri da fotografija ostaje vidljiva na javnom jelovniku. Ne prihvaćati PNG samo zato što je nazvan `.jpg`.
6. Odaberi obrok u managerskom popisu, otvori njegove akcije, prikaži uređivanje i sigurno arhiviranje.
7. Demonstriraj zaštitu obroka povezanog s aktivnom narudžbom: server ne smije dopustiti nevaljanu promjenu/brisanje.

**Očekivano:** javni jelovnik prikazuje samo aktivne nearhivirane obroke, a arhiviranje ne briše povijesne stavke narudžbe.

### Scenarij M2 — termini i rubni slučajevi

1. U `/manager/slots` kreiraj budući termin unutar jednog zagrebačkog dana; postavi `capacity`, `maxOrderSize`, `open`.
2. Kreiraj drugi termin koji se ne preklapa. U popisu provjeri prikaz **jednog datuma i raspona vremena**, pretragu po datumu, sortiranje i paginaciju.
3. Pokušaj novi termin koji se vremenski preklapa s postojećim, uključujući dijeljenje **iste završne minute** → očekuje se `409 SLOT_OVERLAP`.
4. Pokušaj završetak prije početka, prošlo vrijeme, sekunde različite od nule ili prelazak u drugi zagrebački dan → očekuje se validacijsko odbijanje.
5. Pokušaj spustiti `capacity` ispod broja rezerviranih narudžbi → `409 SLOT_CAPACITY_BELOW_RESERVED`.
6. Na terminu s poviješću narudžbi pokušaj izmijeniti vrijeme ili `maxOrderSize` → `409 SLOT_IN_USE`; zatvaranje/brisanje s aktivnim narudžbama također je ograničeno.
7. Pokaži da je izmjena unutar dopuštenih granica moguća i da se obavijest managerskog sučelja osvježava.

**Očekivano:** backend i baza čuvaju vremenske i kapacitetne invarijante, ne samo frontend obrazac.

### Scenarij M3 — sve narudžbe i dashboard

1. Otvori `/manager/orders`. Filtriraj prema kupcu/e-adresi/kodu, statusu i rasponu datuma kreiranja; promijeni sortiranje.
2. Pokaži da su prisutne i povijesne narudžbe `PICKED_UP`, `CANCELLED`, `NO_SHOW`, a ne samo aktivne.
3. Na `/dashboard` odaberi razdoblje, potvrdi filtriranje i osvježi pregled.
4. Objasni `capacity.total`, `capacity.reserved`, `capacity.free`, brojeve narudžbi po statusu i metrike otpada prema **preuzetim odnosno nepreuzetim porcijama**.
5. Iz drugog profila otvori dashboard kao KITCHEN: treba dobiti drukčiji odgovor `scope: OPERATIONS`, bez managerskih polja.
6. Pokaži ispravno ponašanje kad nema rezultata, kada je datum nevaljan i kada su kartice prikazane na mobitelu.

**Očekivano:** prikaz i backend odvajaju prava pristupa i podatke po ulozi, uz valjane datumske filtre.

---

## 6. Napredna pravila — automatizirani dokazi

Ovi scenariji važni su za NWT, ali ih nije sigurno izvoditi nasumično na stvarnim narudžbama. **Koristi isključivo namjensku testnu bazu i postojeće testove.**

| Pravilo | Gdje pokazati | Očekivani dokaz |
|---|---|---|
| Posljednja porcija | `server/tests/phase3.atomic.integration.test.ts` i povezani F4 regresijski testovi | U dva istodobna zahtjeva ne mogu uspjeti oba ako postoji samo jedna porcija. |
| Posljednje mjesto u terminu | Isti skup integracijskih testova | `reservedOrders` nikad ne prelazi `capacity`. |
| Nema djelomične rezervacije | Test narudžbe s nedostupnom stavkom | Neuspjela transakcija ne mijenja porcije drugih jela ni kapacitet. |
| Idempotentnost | Test s istim ključem/sadržajem | Jedna narudžba, isti ID pri replayu; izmijenjen sadržaj odbijen. |
| Otkazivanje | `phase3.lifecycle.integration.test.ts` | Resursi se vraćaju samo jedanput; prekasno otkazivanje odbijeno. |
| Zabrane promjene termina | Integracijski testovi termina, F1–F3 QC i F4 regresija | Preklapanje/prošlost/povijest narudžbi blokiraju zabranjene promjene. |
| Privatni realtime | `phase3.realtime.test.ts` | Kupac ne prima događaje drugog kupca; token i uloga provjereni. |
| `NO_SHOW` i održavanje | `phase3.maintenance.integration.test.ts` | Po isteku postavlja se status i obavijest; ponovni ciklus nema duplikate. |
| Fotografije | QC/integracijski test i ručni restart | Datoteke nisu pohranjene kao novi DB BLOB, a slike prežive restart uz trajan volumen. |

### 6.1. Automatski testovi (Windows CMD)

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

**Što koja naredba radi?** `test:unit` provjerava izolirana pravila, `npm test` poziva zaštićeni integration runner nad **`mealsync_test`**, a `test:e2e` pokreće stvarni Chromium s odvojenom **`mealsync_e2e`** bazom i pripremljenim fixtures. Ne mijenjaj `TEST_DATABASE_URL`/`E2E_DATABASE_URL` na demo ili produkcijski DB da bi se test „uspio” pokrenuti.

### 6.2. Playwright — što mora dokazati

Glavni automatski preglednički tok treba pratiti **CUSTOMER → KITCHEN → CUSTOMER**, koristeći stvarni React UI. API-jem je dopušteno **sigurno pripremiti testne podatke**, ali API zahtjev koji preskače košaricu nije zamjena za E2E interakciju korisnika. Dodatno su korisni provjera role zaštite, manager unosa i osnovni mobilni smoke. Ako E2E padne, pregledaj `playwright-report/` i `test-results/`; sam prolazak `npm run build` ne znači da je E2E prošao.

### 6.3. Automatizirani `NO_SHOW`

`CRON_ENABLED=false` je zadano lokalno stanje. Za demonstraciju održavanja koristi **odvojene, namjenski pripremljene podatke** te po potrebi kontrolirano pokreni jednu instancu schedulera. Provjeri završetak termina, prelazak u `NO_SHOW`, trajnu obavijest i to da **drugi ciklus** ne ponavlja istu promjenu. `NO_SHOW` **ne vraća porcije** u ponudu. Nikad ne pokreći ovaj eksperiment na produkcijskim podacima.

---

## 7. GitHub Actions — provjera integracije

GitHub povijest pokazuje **tko je commitirao i pregledao kod**; CI dodatno dokazuje izvršavanje tipizacije, builda i testova nakon izmjene. Workflow `.github/workflows/quality.yml` uključuje Node 22, PostgreSQL integracijsku i E2E bazu, TypeScript, build, unit/API testove, Chromium E2E i čuvanje Playwright artefakata.

Mateov završni dodatak uključuje i `node --test scripts/release-smoke.test.mjs`. On provjerava **ugovor smoke skripte** bez stvarnog javnog deploymenta. Za novi PR treba provjeriti **novi** GitHub Actions run; uspjeh prethodnog PR-a ne zamjenjuje ovu provjeru. Na trenutnom `main` koristi se `runs-on: ubuntu-24.04`, što treba očuvati u završnom workflowu nakon Tinovih popravaka.

Za dokaz zabilježi URL stvarnog Actions runa, commit, datum, naziv posla i završni rezultat. Ako padne, na odgovarajućem branchu popravi uzrok i pokreni ponovno; nikada ne označavaj neuspjeh kao PASS.

---

## 8. Javna objava — odvojeno od gotovog koda

U repozitoriju je pripremljena konfiguracija `deploy/`: jedan VPS, Caddy HTTPS reverse proxy, Express/Socket.IO, PostgreSQL, trajan volumen slika i **jedna** instanca schedulera. **To nije dokaz da hosting već postoji.**

Prije konačnog `GO` na javnoj instanci provjeri:

1. DNS i `https://STVARNA_DOMENA` s druge mreže; valjan TLS certifikat. Ne upisivati nepostojeći URL u README.
2. Otvaranje `/menu` i osvježavanje duboke frontend rute `/orders` bez 404 na reverse proxyju.
3. `GET /api/health`, javni menu, prijavu svih triju uloga i backend `401/403` zaštitu.
4. Socket.IO uspostavu preko HTTPS/WSS, prekid i ponovno povezivanje uz REST sinkronizaciju.
5. Manager upload JPEG-a, provjeru slike **nakon restarta/redeploya**, trajnost narudžbi i baze. Ne smiju se brisati volumeni.
6. Nadzor jedne scheduler instance; izostanak duplih `NO_SHOW` obavijesti, nakon kontrolirane testne provjere.
7. Sigurnosnu kopiju PostgreSQL baze i odvojenu sigurnosnu kopiju slika; provjeru povrata barem u izoliranom okruženju.
8. Provjeru starih `imageData` redaka **prije** migracije postojeće produkcijske baze, ako ih ima; ne zaobilaziti zaštitni SQL preduvjet.

**Read-only smoke (izvan VPS-a):**

```cmd
node scripts/release-smoke.mjs https://STVARNA_DOMENA
```

Bez posebnih prijavnih varijabli ova skripta provjerava liveness, javni jelovnik i anonimna odbijanja. Za ovlaštene provjere koristi zasebno zadane `SMOKE_CUSTOMER_EMAIL` i `SMOKE_CUSTOMER_PASSWORD`, analogno za `KITCHEN` i `MANAGER`. **Ne upisuj produkcijske lozinke u CMD povijest, dokumente ili CI logove;** opskrbi ih sigurnim načinom upravljanja tajnama. Skripta ne izvršava upise.

---

## 9. Završna evidencija — upisuje se nakon stvarne provjere

Upiši stvarno **okruženje, datum, commit i dokaz**. Oznake: `PASS`, `FAIL`, `BLOCKED`, `NOT EXECUTED`. Prazan/neizveden test nije PASS.

| Provjera | Dokaz / naredba | Status prije provjere |
|---|---|---|
| Instalacija ovisnosti | `npm ci`; zapis izlaza i exit code | `PASS` |
| TypeScript i build | `npm run typecheck`, `npm run build` | `PASS` |
| Unit testovi | `npm run test:unit` | `PASS` |
| API/DB integracija | `npm test`, odvojena `mealsync_test` baza | `PASS` |
| Preglednički E2E | `npm run test:e2e`, odvojena `mealsync_e2e` baza | `PASS` |
| Release-smoke unit | `node --test scripts/release-smoke.test.mjs` | `PASS` |
| GitHub Actions za završni PR | Stvarni run URL i provjere | `PASS` |
| CUSTOMER → KITCHEN → CUSTOMER | Pokazani `displayCode`, statusi, spremljene obavijesti | `PASS` |
| MANAGER: obroci, termini, povijest, dashboard | Zapis o pregledanim funkcijama i negativnom scenariju | `PASS` |
| Sigurnost i konkurentnost | 401/403/404/409 i paralelne rezervacije | `PASS` |
| Mobilni UI, tema, tipkovnica | 320, 390, 650, 768 i desktop | `PASS` |
| Javna domena i HTTPS/WSS | Stvarna adresa i certifikat, mrežna provjera | `PASS` |
| Trajnost fotografija, baze, scheduler | Restart/redeploy + backup + kontrolirani maintenance | `PASS` |
| Read-only javni smoke | `release-smoke.mjs` i spremljen izlaz | `PASS` |

---

## 10. Kratki raspored prezentacije (bez suvišnih slajdova)

| Redoslijed | Tko / što pokazuje | Okvirni sadržaj |
|---|---|---|
| 1. | Zajednički dio | Arhitektura, javni jelovnik, prijava i role zaštita. |
| 2. | MANAGER | Katalog, obrok, termin, negativna pravila, izvještaj. |
| 3. | CUSTOMER | Košarica, potvrda s ključem, moje narudžbe, obavijesti. |
| 4. | KITCHEN | Kuhinjski red, dopuštene promjene statusa, realtime. |
| 5. | Testovi i CI | Atomic/idempotency test, Playwright, stvarni Actions run. |
| 6. | Isporuka | Upute za lokalno pokretanje, deploy konfiguracija, stvarni hosting status i otvorene točke. |

Za svaku demonstriranu funkciju član treba znati **koji dio aplikacije je izvršava**, **zašto postoji pravilo** i **što se događa kod nevaljanog zahtjeva**. GitHub review i pojedinačna autorstva dokumentirani su poviješću PR-ova.

**MealSync · Grupa 3 · Napredne web tehnologije · FESB Split**
