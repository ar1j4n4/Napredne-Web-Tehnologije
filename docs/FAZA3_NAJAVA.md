# MealSync — najava Faze 3

MealSync je web aplikacija za planiranje i naručivanje obroka uz odabir termina preuzimanja, upravljanje ponudom i kuhinjski radni red. Razvija je **Grupa 3** u sklopu kolegija Napredne web tehnologije (FESB Split).

## Gdje smo danas

**Faza 1** donijela je React + Express + PostgreSQL + Prisma temelj te prikaz obroka iz baze. **Faza 2** integrirala je autentifikaciju, JWT/RBAC, upravljačke funkcije, košaricu, osnovno naručivanje i kuhinjski workflow. Dostupnost svih ručnih browser testova prethodne faze nije potpuno dokumentirana.

## Što planiramo u Fazi 3

- **Pouzdano naručivanje:** atomarno smanjivanje porcija i rezervacija kapaciteta, zaštita od paralelnih zahtjeva te idempotentno ponavljanje kreiranja narudžbe.
- **Poslovni lifecycle:** sigurno otkazivanje, točno jedan povrat resursa i kontrolirani prijelazi stanja `CONFIRMED → PREPARING → READY → PICKED_UP` uz `CANCELLED` i `NO_SHOW`.
- **Real-time:** autentificirani Socket.IO eventovi prema privatnim korisničkim/kuhinjskim sobama; REST resinkronizacija nakon ponovnog spajanja.
- **Obavijesti i održavanje:** trajne notifikacije, read/unread, background zatvaranje termina i ponovljiv NO_SHOW obračun.

Nastavljamo koristiti React, TypeScript, Redux Toolkit, Express, JWT, PostgreSQL i Prisma; planira se dodati **Socket.IO** za pravodobne signale. Baza i HTTP API ostaju mjerodavni izvor podataka.

## Tim i redoslijed integracije

| Redoslijed | Član | Zadatak | Branch | Reviewer |
|---:|---|---|---|---|
| 1 | Rogošić Luka | Domain / baza / inkrementalna migracija | `feat/f3-domain-foundation` | Kokan Gabriel |
| 2 | Galić Ivan | Atomarno naručivanje / konkurentnost / idempotency | `feat/f3-atomic-orders-idempotency` | Dragun Karlo |
| 3 | Kokan Gabriel | Cancellation / exactly-once povrat / state machine | `feat/f3-order-cancellation-lifecycle` | Rogošić Luka |
| 4 | Radeljak Arijana | Persistirane notifikacije / ponovljiv maintenance job | `feat/f3-notifications-maintenance` | Galić Ivan |
| 5 | Dragun Karlo | Socket.IO backend / JWT autentikacija / privatne sobe | `feat/f3-realtime-server-tests` | Sablić Tino |
| 6 | Sablić Tino | Frontend Socket.IO lifecycle / reconnect / REST resync | `feat/f3-client-realtime-reconnect` | Jeličić Mateo |
| 7 | Jeličić Mateo | Customer retry / cancel UI / notifications ekran | `feat/f3-advanced-customer-ui` | Radeljak Arijana |

Svaki član radi u svom Git branchu od aktualnog `main`, otvara Issue i PR te dobiva review. Merge ide navedenim redoslijedom zbog zajedničkih datoteka i transakcijskih ovisnosti.

## Kako ćemo dokazivati kvalitetu

Predviđeni su automatski integracijski testovi uz zasebni PostgreSQL: zadnja porcija, zadnje slobodno mjesto, replay ključa, cancellation race, zabrane lifecyclea, izolacija socket soba, read/unread i dvostruko izvršavanje maintenancea. Postojeći testovi prethodnih faza moraju ostati zeleni. **Sve su navedene F3 funkcionalnosti plan, ne tvrdnja da su već spojene ili verificirane.**

## Što namjerno ostaje za Fazu 4

Završna analitika i reporting, pretraživanje/filtriranje, E2E browser provjere, CI/CD, deployment, prošireni OpenAPI, UX/accessibility završetak i produkcijska dokumentacija — ovisno o konačnoj službenoj matrici.

> Napomena: ovaj tekst objavljuje se kao *najava*, odvojeno od postojećeg detaljnog GitHub `README.md`; ne briše niti zamjenjuje postojeću dokumentaciju.
