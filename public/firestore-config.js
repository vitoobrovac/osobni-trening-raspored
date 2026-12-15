export const collections = ['users','memberships','bookings','series','waitlist','weights','privateNotes','feedback','notifications','blocks'];
const mapValues = (entries,transform) => Object.fromEntries(Object.entries(entries || {}).map(([key,value]) => [key,transform(value,key)]));
const writeWindows = windows => windows.map(([from,to]) => ({from,to}));
const readWindows = windows => windows.map(({from,to}) => [from,to]);

export function encodeStudioConfig({settings,availability,staffNotices}) {
  return {
    encoding:1, staffNotices,
    settings:{...settings,hours:settings.hours.map(windows => ({windows:writeWindows(windows)})),
      dates:mapValues(settings.dates,item => ({...item,windows:writeWindows(item.windows)}))},
    availability:mapValues(availability,schedule => mapValues(schedule,(windows,key) => key === 'weekly'
      ? windows.map(day => ({windows:writeWindows(day)})) : writeWindows(windows)))
  };
}
export function readConfig(config) {
  const { encoding, settings, availability, staffNotices } = config;
  if (!encoding) return {settings,availability,staffNotices};
  return {
    staffNotices,
    settings:{...settings,hours:settings.hours.map(day => readWindows(day.windows)),
      dates:mapValues(settings.dates,item => ({...item,windows:readWindows(item.windows)}))},
    availability:mapValues(availability,schedule => mapValues(schedule,(windows,key) => key === 'weekly'
      ? windows.map(day => readWindows(day.windows)) : readWindows(windows)))
  };
}
