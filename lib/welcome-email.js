const studioSender = 'Osobni trening <info@osobni-trening.hr>';
const defaultAppUrl = 'https://osobni.trening.hr';
const escapeHtml = value => value.replace(/[&<>"']/g,char => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char]);

export function welcomeEmail({apiKey,from = studioSender,appUrl = defaultAppUrl},send = fetch) {
  if (!apiKey) return null;
  const url = new URL(appUrl);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('FORMA_APP_URL mora biti HTTPS poveznica za prijavu.');
  }

  return async ({id,email,first,username}) => {
    const greeting = `Bok, ${first}!`;
    const welcome = 'Dobro došli u studio Osobni trening. Vaš račun za rezervaciju treninga je spreman.';
    const signIn = `Prijavite se korisničkim imenom ${username} i lozinkom koju ste dobili od studija.`;
    const text = [greeting,welcome,signIn,`Otvori aplikaciju: ${appUrl}`,'Vidimo se na treningu!\nStudio Osobni trening'].join('\n\n');
    const html = `<p>${escapeHtml(greeting)}</p><p>${welcome}</p><p>${escapeHtml(signIn)}</p>
      <p><a href="${escapeHtml(appUrl)}">Otvori aplikaciju</a></p><p>Vidimo se na treningu!<br>Studio Osobni trening</p>`;
    const response = await send('https://api.resend.com/emails',{
      method:'POST',
      headers:{
        'Authorization':'Bearer ' + apiKey,
        'Content-Type':'application/json',
        'Idempotency-Key':'welcome-client/' + id
      },
      body:JSON.stringify({from,to:[email],subject:'Dobro došli u Osobni trening',text,html}),
      signal:AbortSignal.timeout(8_000)
    });
    if (!response.ok) throw new Error('Resend HTTP ' + response.status);
    if (!(await response.json()).id) throw new Error('Resend nije potvrdio prihvat poruke.');
  };
}
