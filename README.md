# Osobni trening

Osobni trening je aplikacija za rezervacije treninga, članarine, praćenje napretka i bilješke nakon treninga. Sučelje je na hrvatskom i prilagođeno telefonima. Raspored se otvara u tjednoj mreži s mjesečnim odabirom datuma i može se prebaciti na dnevni popis.

## Pokretanje u VS Codeu

Instalirajte Node.js 20 ili noviji i pokrenite `yarn install --frozen-lockfile`. Postavite Google Application Default Credentials s dozvolom za Firestore. Zatim pokrenite `node server.js` i otvorite [localhost:3000](http://localhost:3000). Prijavite se dodijeljenim korisničkim imenom i lozinkom.

## Isprobajte na telefonu

Možete uključiti prikaz za mobilne uređaje u alatima preglednika. Za test na fizičkom telefonu ostavite računalo i telefon na istoj pouzdanoj Wi‑Fi mreži, zaustavite postojeći poslužitelj i pokrenite ga u PowerShellu ovako:

```powershell
$env:FORMA_HOST = '0.0.0.0'
node server.js
```

Na telefonu otvorite adresu računala s nastavkom `:3000`, primjerice `http://192.168.1.50:3000`. Windowsov vatrozid mora dopustiti lokalnu vezu na privatnoj mreži. Nakon testa zaustavite poslužitelj i uklonite postavku naredbom `Remove-Item Env:FORMA_HOST`.

Aplikacija ima manifest za instalaciju. Instalacija na telefonu traži HTTPS i preglednik koji podržava instalaciju web-aplikacije.

## Pravila primijenjena u prototipu

- Datumi i rokovi koriste vremensku zonu Europe/Zagreb. Tjedan počinje u ponedjeljak. Nedjeljom početni prikaz otvara sljedeći tjedan.
- Klijenti mogu rezervirati u radnom vremenu studija i kad nema raspoređenog trenera. Ako je dostupno više trenera, prednost ima trener s manje istodobnih rezervacija. Dnevna iznimka zamjenjuje redovno radno vrijeme trenera za taj datum.
- Administrator može izbrisati račun trenera. Buduće rezervacije klijenata ostaju u rasporedu i dodjeljuju se drugom treneru ako je dostupan.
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

## Firestore i hosting

Firebase Hosting poslužuje datoteke iz mape `public`. Web-aplikacija izravno čita i zapisuje podatke u `forma/studio` projekta `osobni-trening-raspored`. Prijava uspoređuje polje `password` s unesenom lozinkom. Pravila iz repozitorija omogućuju svakome čitanje i izmjenu podataka u tom dijelu baze, uključujući korisničke lozinke.

Za objavu se koristi `firebase deploy --only firestore:rules,hosting --project osobni-trening-raspored`. Početno postavljanje praznog projekta radi naredba `yarn cloud:bootstrap PROJEKT` uz varijable `FORMA_ADMIN_USERNAME` i `FORMA_ADMIN_PASSWORD`.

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
