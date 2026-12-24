import { localNow, matchesWait, slotIsFree, whatsappOptedIn } from './domain.js';

const relevanceWindow = 15 * 60_000;

async function sendSlotAvailable(apiKey, {to,day,time,idempotencyKey}) {
  const date = day.split('-').reverse().join('.') + '.';
  const response = await fetch('https://api.cosend.app/v1/messages',{
    method:'POST',
    headers:{
      'Authorization':'Bearer ' + apiKey,
      'Content-Type':'application/json',
      'Idempotency-Key':idempotencyKey
    },
    body:JSON.stringify({
      to,
      type:'template',
      template:{
        name:'termin_osloboden',
        language:{code:'hr'},
        components:[{type:'body',parameters:[
          {type:'text',text:date},
          {type:'text',text:time + ' sati'}
        ]}]
      }
    }),
    signal:AbortSignal.timeout(35_000)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const code = body?.error?.code;
    const detail = typeof code === 'number' || /^[a-z0-9_]{1,60}$/i.test(code ?? '') ? ' / ' + code : '';
    throw Object.assign(new Error(`Cosend HTTP ${response.status}${detail}`),{
      retryable:response.status === 429 || response.status >= 500 || code === 'idempotency_key_in_flight'
    });
  }
  if (!body?.id) throw new Error('Cosend nije vratio identifikator poruke.');
  if (body.status === 'failed') {
    const code = Number.isInteger(body.error_code) ? ' / ' + body.error_code : '';
    throw Object.assign(new Error('Cosend je prijavio neuspješno slanje' + code),{retryable:false});
  }
}

export function whatsappNotifications(apiKey) {
  if (!apiKey?.startsWith('csk_live_')) return null;

  const eligible = user => user?.role === 'client' && !user.blocked && !user.deletedAt &&
    whatsappOptedIn(user);

  return {
    queue(state,firstNotice) {
      for (const notice of state.notifications.slice(firstNotice)) {
        if (notice.kind !== 'slot-available') continue;
        const client = state.users.find(user => user.id === notice.clientId);
        if (eligible(client)) notice.whatsappDelivery = {
          status:'pending', consentAt:client.whatsappConsent.grantedAt
        };
      }
    },
    async sendPending(store,state) {
      for (const notice of state.notifications) {
        const {whatsappDelivery:delivery} = notice;
        if (notice.kind !== 'slot-available' || delivery?.status !== 'pending') continue;
        const client = await store.userById(notice.clientId);
        // Never replay beyond Cosend's idempotency window or send an outdated slot alert.
        const stillRelevant = Date.now() - Date.parse(notice.created) < relevanceWindow &&
          eligible(client) && client.whatsappConsent.grantedAt === delivery.consentAt &&
          slotIsFree(state,notice.day,notice.time,localNow()) &&
          state.waitlist.some(wait => wait.clientId === client.id && matchesWait(wait,notice.day,notice.time));
        let status = 'skipped';
        if (stillRelevant) {
          try {
            await sendSlotAvailable(apiKey,{to:client.whatsappConsent.phone,day:notice.day,time:notice.time,idempotencyKey:notice.id});
            status = 'accepted';
          } catch (error) {
            console.error('WhatsApp obavijest:',error.retryable === undefined ? 'Cosend nije odgovorio.' : error.message);
            if (error.retryable !== false) continue;
            status = 'failed';
          }
        }
        await store.update(current => {
          const saved = current.notifications.find(item => item.id === notice.id);
          if (saved?.whatsappDelivery?.status === 'pending') saved.whatsappDelivery.status = status;
        });
      }
    }
  };
}
