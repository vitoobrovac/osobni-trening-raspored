# Osobni trening

Osobni trening je lokalni prototip za rezervacije treninga, članarine, praćenje napretka i bilješke nakon treninga. Sučelje je na hrvatskom i prilagođeno telefonima. Raspored se otvara u tjednoj mreži s mjesečnim odabirom datuma i može se prebaciti na dnevni popis.

## Pokretanje u VS Codeu

1. Instalirajte Node.js 20 ili noviji.
2. U VS Codeu otvorite ovu mapu i pokrenite `node server.js` u terminalu.
3. Otvorite [http://localhost:3000](http://localhost:3000).

Nema paketa za instalaciju. Pri prvom pokretanju aplikacija upisuje izmišljene podatke u `data/forma.json`. Promjene se spremaju odmah i ostaju nakon ponovnog pokretanja. Za novu demonstraciju zaustavite poslužitelj i preimenujte tu datoteku kao sigurnosnu kopiju. Sljedeće pokretanje izradit će nove demo podatke s datumima blizu današnjeg dana.

| Uloga | Korisničko ime | Lozinka |
| --- | --- | --- |
| Klijent | `ana` | `Forma123!` |
| Trener | `trener` | `Forma123!` |
| Administrator | `admin` | `Forma123!` |

Na prijavi možete odabrati i istoimeni demo gumb. Za provjeru više uloga istodobno koristite različite profile preglednika ili običan i privatni prozor.

## Isprobajte na telefonu

Možete uključiti prikaz za mobilne uređaje u alatima preglednika. Za test na fizičkom telefonu ostavite računalo i telefon na istoj pouzdanoj Wi‑Fi mreži, zaustavite postojeći poslužitelj i pokrenite ga u PowerShellu ovako:

```powershell
$env:FORMA_HOST = '0.0.0.0'
node server.js
```

Na telefonu otvorite adresu računala s nastavkom `:3000`, primjerice `http://192.168.1.50:3000`. Windowsov vatrozid mora dopustiti lokalnu vezu na privatnoj mreži. Nakon testa zaustavite poslužitelj i uklonite postavku naredbom `Remove-Item Env:FORMA_HOST`.

Aplikacija ima manifest za instalaciju. Instalacija na telefonu traži HTTPS i preglednik koji podržava instalaciju web-aplikacije. Rezervacije i ostale promjene zahtijevaju vezu s lokalnim poslužiteljem.

## Pravila primijenjena u prototipu

- Datumi i rokovi koriste vremensku zonu Europe/Zagreb. Tjedan počinje u ponedjeljak. Nedjeljom početni prikaz otvara sljedeći tjedan.
- Sustav dodjeljuje dostupnog trenera. Kada ih je dostupno više, prednost ima trener s manje istodobnih rezervacija. Dnevna iznimka zamjenjuje redovno radno vrijeme trenera za taj datum.
- Centar može imati do pet aktivnih trenera. Obojena pozadina se ravnomjerno dijeli među trenerima koji rade istodobno. Imena su u legendi iznad rasporeda.
- Brisanje klijenta uklanja njegov račun iz aktivnog popisa, onemogućuje prijavu i otkazuje buduće termine. Ako trener zatraži brisanje klijenta s članarinom koja još nije istekla, administrator odobrava ili odbija zahtjev. Administrator iz arhive može vratiti račun, bez automatskog vraćanja otkazanih rezervacija.
- Članarina započeta 14/03/2026 istječe na početku 14/04/2026. Ako sljedeći mjesec nema odgovarajući dan, istek pada na njegov zadnji dan. Tjedni limit obuhvaća sve naplaćene treninge istog tjedna, uključujući prijelaz između dviju članarina.
- Redovno radno vrijeme je 07:00–22:00 ponedjeljkom, srijedom i petkom (zadnji početak u 20:30) te 14:00–22:00 utorkom i četvrtkom. Vikendom je studio zatvoren. Administrator može mijenjati radno vrijeme i zadnji početak za svaki dan u tjednu ili za pojedinačni datum te dodavati dnevne obavijesti za osoblje.
- Od 21:00 dan prije treninga otkazivanje oslobađa mjesto, a trening se računa u limit. Propušteni termini također se računaju u limit. Administrator može odobriti povrat kod kasnog otkazivanja.
- Osoblje može postaviti ponavljajuću rezervaciju do isteka članarine. Aplikacija prijavljuje preskočene datume. Obnova članarine ne produljuje postojeću seriju.
- Klijent može ostaviti jednu bilješku o vlastitom završenom treningu. Osoblje je može pregledati u profilu klijenta.
- Lista čekanja šalje obavijest kada se oslobodi mjesto. Klijent tada može otvoriti raspored i rezervirati. Podsjetnici za sutrašnji trening i skori istek prikazuju se u aplikaciji.
- Administratorska iznimka može zaobići dostupnost i ograničenja članarine. Kapacitet termina i zabrana preklapanja za istog klijenta vrijede i tada.

## Testovi i podaci

Pokrenite `node --test`. Testovi provjeravaju rezervacije, članarine, rok otkazivanja, listu čekanja, ponavljanje, privatnost i spremanje nakon ponovnog pokretanja. Testovi koriste privremenu bazu.

Poslužitelj koristi Node.js, a sučelje HTML, CSS i JavaScript. Lokalni način rada sprema podatke u JSON i koristi jedan proces. U oblaku podatke sprema Firestore. SMS i WhatsApp nisu povezani.

## Pokretanje s Firestoreom

Node.js provjerava korisničko ime i hash lozinke iz Firestorea te vraća sesijski kolačić. Rezervacije se zapisuju u Firestore transakcijom. Firestore pravila zadržavaju pristup podacima na poslužitelju.

Za pristup stvarnom Firestoreu postavite Google Application Default Credentials s dozvolom za bazu. U lokalnom razvoju možete ih postaviti naredbom `gcloud auth application-default login`. Na Node.js hostingu koristite identitet poslužitelja ili konfigurirajte `GOOGLE_APPLICATION_CREDENTIALS` izvan repozitorija.

```powershell
yarn install --frozen-lockfile
$env:FORMA_FIRESTORE_PROJECT = 'osobni-trening-raspored'
$env:FORMA_DATASET = 'demo'
node server.js
```

U `forma/demo` već su izmišljeni korisnici. Za stvarni rad koristi se odvojeni prostor `forma/studio`. Node.js hosting treba pokrenuti `node server.js`, postaviti `FORMA_HOST=0.0.0.0` i za HTTPS navesti javnu adresu u `FORMA_PUBLIC_URL`. Platforma može dodijeliti port varijablom `PORT`. Za lokalni način uklonite `FORMA_FIRESTORE_PROJECT`.

Za provjeru rada s bazom pokrenite `firebase.cmd emulators:exec --project demo-forma --only firestore 'node --test test/firebase.test.js'`.

## Prvi push na GitHub

Ako otvoreni terminal u VS Codeu još koristi stari PATH, zatvorite i ponovno otvorite VS Code. U terminalu pokrenite:

```powershell
Set-Location 'D:\Desktop\sk\sk_raspored'
git --version
git init -b main
git add .
git status --short
git commit -m "Connect booking app to Firestore"
git remote add origin https://github.com/vitoobrovac/osobni-trening-raspored.git
git push -u origin main
```
