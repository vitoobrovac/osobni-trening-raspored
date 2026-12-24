# Osobni trening

Osobni trening je aplikacija za rezervacije treninga, članarine, praćenje napretka i bilješke nakon treninga. Članovi na telefonu odabiru datum na mjesečnom kalendaru, zatim vrijeme treninga. Nakon potvrde vraćaju se na kalendar. Osoblje ima tjedni i dnevni pregled.

## Pokretanje u VS Codeu

Instalirajte Node.js 20 ili noviji i pokrenite `yarn install --frozen-lockfile`. Postavite Google Application Default Credentials s dozvolom za Firestore ili upotrijebite postojeću lokalnu datoteku `data/service-account.json`. Zatim pokrenite `node --watch server.js` i otvorite [localhost:3000](http://localhost:3000). Prijavite se dodijeljenim korisničkim imenom i lozinkom. Poslužitelj mora ostati pokrenut dok koristite lokalnu aplikaciju. Opcija `--watch` automatski ponovno učitava poslužiteljski kod nakon izmjena.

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
- Klijenti rezerviraju do kraja sljedećeg kalendarskog tjedna. Uz omogućene stalne termine mogu rezervirati za cijelu članarinu, uz postojeća pravila o uplati, broju treninga i dostupnosti. Rok ručnog upisa osoblja može se zasebno podesiti.
- Trener ima osnovni raspored za svih sedam dana. U prikazu dostupnosti može odabrati pojedini tjedan, kopirati prethodni tjedan ili osnovni raspored, prilagoditi intervale i spremiti promjene za odabrane datume.
- Klijenti rezerviraju do kraja sljedećeg kalendarskog tjedna. Uz omogućene stalne termine mogu rezervirati za cijelu članarinu, uz postojeća pravila o uplati, broju treninga i dostupnosti. Rok ručnog upisa osoblja može se zasebno podesiti.
- Trener ima osnovni raspored za svih sedam dana. U prikazu dostupnosti može odabrati pojedini tjedan, kopirati prethodni tjedan ili osnovni raspored, prilagoditi intervale i spremiti promjene za odabrane datume.
- Klijenti mogu rezervirati u radnom vremenu studija i kad nema raspoređenog trenera. Ako je dostupno više trenera, prednost ima trener s manje istodobnih rezervacija. Dnevna iznimka zamjenjuje redovno radno vrijeme trenera za taj datum.
- Administrator može izbrisati račun trenera. Buduće rezervacije klijenata ostaju u rasporedu i dodjeljuju se drugom treneru ako je dostupan.
- Centar može imati do pet aktivnih trenera. Obojena pozadina se ravnomjerno dijeli među trenerima koji rade istodobno. Imena su u legendi iznad rasporeda.
- Brisanje klijenta uklanja njegov račun iz aktivnog popisa, onemogućuje prijavu i otkazuje buduće termine. Ako trener zatraži brisanje klijenta s članarinom koja još nije istekla, administrator odobrava ili odbija zahtjev. Administrator iz arhive može vratiti račun, bez automatskog vraćanja otkazanih rezervacija.
- Članarina započeta 14/03/2026 istječe na početku 14/04/2026. Ako sljedeći mjesec nema odgovarajući dan, istek pada na njegov zadnji dan. Treneri i administratori mogu evidentirati uplatu pri dodavanju ili uređivanju klijenta. Za rezervacije je potrebna potvrđena uplata, uz najviše 2 ili 3 treninga tjedno te 9 ili 13 u pojedinoj članarini. Tjedni limit obuhvaća i prijelaz između dviju članarina. Članovi na sučelju nemaju brojače.
- Redovno radno vrijeme je 07:00–22:00 ponedjeljkom, srijedom i petkom (zadnji početak u 20:30) te 14:00–22:00 utorkom i četvrtkom. Vikendom je studio zatvoren. Administrator može mijenjati radno vrijeme i zadnji početak za svaki dan u tjednu ili za pojedinačni datum te dodavati dnevne obavijesti za osoblje.
- Od 21:00 dan prije treninga otkazivanje oslobađa mjesto, a trening se računa u limit. Propušteni termini također se računaju u limit. Promjena vremena istog datuma dostupna je do početka rezerviranog treninga. Administrator može odobriti povrat kod kasnog otkazivanja.
- Član može unaprijed najaviti pauzu od 7 ili 14 dana u profilu. Unutar tri uzastopne članarine dopušteno je ukupno 14 dana. Pauza produljuje istek i ne povećava limit treninga. Rezervacije obuhvaćene pauzom otkazuju se bez gubitka treninga.
- U subotu od 08:00 administrator dobiva obavijesti za članove s plaćenom članarinom koji nemaju rezervaciju za sljedeći tjedan i nisu najavili pauzu. Iz obavijesti može svakom članu poslati jedan podsjetnik. Treća i šesta uzastopna plaćena članarina stvaraju obavijest o popustu za sljedeću članarinu od 5% odnosno 10%.
- Osoblje može postaviti ponavljajuću rezervaciju do isteka članarine. Aplikacija prijavljuje preskočene datume. Obnova članarine ne produljuje postojeću seriju.
- Klijent može ostaviti jednu bilješku o vlastitom završenom treningu. Osoblje je može pregledati u profilu klijenta.
- Lista čekanja šalje obavijest kada se oslobodi mjesto. Klijent tada može otvoriti raspored i rezervirati. Podsjetnici za sutrašnji trening i skori istek prikazuju se u aplikaciji.
- Administratorska iznimka može zaobići pravila dostupnosti. Potvrđena uplata, pauze, limiti članarine, kapacitet termina i zabrana preklapanja vrijede i tada.

## Testovi i podaci

Pokrenite `node --test`. Testovi provjeravaju rezervacije, članarine, rok otkazivanja, listu čekanja, ponavljanje, privatnost i spremanje nakon ponovnog pokretanja. Testovi koriste privremenu bazu.

## Pozdravni e-mail za nove klijente

Kad trener ili administrator spremi novog klijenta, server šalje pozdrav na njegovu e-mail adresu. Poruka sadrži korisničko ime i poveznicu za prijavu. Lozinku klijent dobiva od studija. Ako slanje ne uspije, račun je spremljen i aplikacija prikaže status slanja.

Za slanje verificirajte domenu pošiljatelja u Resendu i postavite serversku tajnu `FORMA_RESEND_API_KEY` s dozvolom za slanje. Zadani pošiljatelj je `Osobni trening <info@osobni-trening.hr>`. Za drugu adresu studija na verificiranoj domeni postavite `FORMA_WELCOME_EMAIL_FROM`. Zadana poveznica je `https://osobni.trening.hr` i može se promijeniti varijablom `FORMA_APP_URL`.

## Firestore i hosting

Firebase Hosting poslužuje statičko sučelje, a zahtjevi `/api/**` idu na Cloud Run poslužitelj `forma-raspored` u regiji `europe-west1`. Poslužitelj provjerava ovlasti i provodi transakcije u `forma/studio`. Firestore pravila zabranjuju izravni pristup iz preglednika. Sesije na Cloud Runu spremaju se u privatnu Firestore kolekciju.

Prije objave nove verzije uspostavite Cloud Run servis iz priloženog Dockerfilea, s dozvolom za Firestore i nazivom/regijom iz `firebase.json`. Za automatske obavijesti i kad nitko ne koristi aplikaciju potreban je najmanje jedan stalno aktivan primjerak s dodijeljenim procesorom izvan HTTP zahtjeva. Cloud Run usluga mora biti dostupna Firebase Hostingu; aplikacija sama provjerava prijavu na svakom API zahtjevu.

```powershell
gcloud run deploy forma-raspored --source . --region europe-west1 --project osobni-trening-raspored --allow-unauthenticated --min-instances 1 --no-cpu-throttling --set-env-vars FORMA_FIRESTORE_PROJECT=osobni-trening-raspored
```

Migracija postojeće baze čuva datume članarina i postojeće uplate. Dodaje polje za pauze, a članarine bez evidentirane potvrde označava kao neplaćene. Prvo provjerite broj zapisa, pa primijenite migraciju.

```powershell
node scripts/migrate-memberships.js osobni-trening-raspored
node scripts/migrate-memberships.js osobni-trening-raspored --apply
firebase deploy --only firestore:rules,hosting --project osobni-trening-raspored
```

Za prazni projekt koristi se `yarn cloud:bootstrap PROJEKT` uz varijable `FORMA_ADMIN_USERNAME` i `FORMA_ADMIN_PASSWORD`.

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
