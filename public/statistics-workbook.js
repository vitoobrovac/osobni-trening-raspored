import { studioStatistics } from './statistics.js';

const xml = value => String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';

function columnName(index) {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1)/26)) name = String.fromCharCode(65 + (n - 1)%26) + name;
  return name;
}

function worksheet(rows) {
  const widths = rows[0].map((header,i) => Math.min(42,Math.max(12,String(header).length + 3,...rows.slice(1,150).map(row => String(row[i] ?? '').length + 2))));
  const ref = `A1:${columnName(rows[0].length-1)}${rows.length}`;
  return declaration + `<worksheet xmlns="${spreadsheet}"><dimension ref="${ref}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((width,i) => `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((row,i) => `<row r="${i+1}">${row.map((value,j) => {
    const address = columnName(j) + (i+1);
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${address}"><v>${value}</v></c>`;
    return `<c r="${address}" t="inlineStr"${i === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  }).join('')}</row>`).join('')}</sheetData><autoFilter ref="${ref}"/></worksheet>`;
}

// XLSX uses a ZIP container. Entries are stored without compression and protected by CRC-32.
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const chunks = [], directory = [];
  const encoder = new TextEncoder();
  let offset = 0, directorySize = 0;
  for (const [path,content] of files) {
    const name = encoder.encode(path), data = encoder.encode(content), crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);
    local.setUint16(4,20,true);
    local.setUint16(12,33,true);
    local.setUint32(14,crc,true);
    local.setUint32(18,data.length,true);
    local.setUint32(22,data.length,true);
    local.setUint16(26,name.length,true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    central.setUint16(6,20,true);
    central.setUint16(14,33,true);
    central.setUint32(16,crc,true);
    central.setUint32(20,data.length,true);
    central.setUint32(24,data.length,true);
    central.setUint16(28,name.length,true);
    central.setUint32(42,offset,true);
    chunks.push(new Uint8Array(local.buffer),name,data);
    directory.push(new Uint8Array(central.buffer),name);
    offset += local.byteLength + name.length + data.length;
    directorySize += central.byteLength + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);
  end.setUint16(10,files.length,true);
  end.setUint32(12,directorySize,true);
  end.setUint32(16,offset,true);
  const result = new Uint8Array(offset + directorySize + end.byteLength);
  let position = 0;
  for (const bytes of [...chunks,...directory,new Uint8Array(end.buffer)]) {
    result.set(bytes,position);
    position += bytes.length;
  }
  return result;
}

function workbook(sheets) {
  const files = [
    ['[Content_Types].xml',declaration + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels',declaration + `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',declaration + `<workbook xmlns="${spreadsheet}" xmlns:r="${relationships}"><bookViews><workbookView/></bookViews><sheets>${sheets.map(([name],i) => `<sheet name="${xml(name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',declaration + `<Relationships xmlns="${packageRelationships}">${sheets.map((_,i) => `<Relationship Id="rId${i+1}" Type="${relationships}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${relationships}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',declaration + `<styleSheet xmlns="${spreadsheet}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF684D35"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map(([,rows],i) => [`xl/worksheets/sheet${i+1}.xml`,worksheet(rows)])
  ];
  return zip(files);
}

const periodFields = [['Članarine','memberships'],['Plaćene','paid'],['Neplaćene','unpaid'],['Novi klijenti','newClients'],['Novi – platili do danas','newClientsPaid'],['Novi – aktivni danas','newClientsActive'],['Novi – prosječno plaćenih dana do danas','newClientsAvgDays'],['Postojeći klijenti','returningClients'],['Odlasci','departures'],['Obnove','renewals'],['Uzastopne obnove','consecutive'],['Održani treninzi','attended'],['Propušteni','missed'],['Otkazani','cancelled'],['Kasno otkazani','late'],['Rezervirano / bez evidencije','booked']];

export function statisticsWorkbook(db, today) {
  const {month,year,total,allMonths,retention,clients} = studioStatistics(db,today);
  const profiles = retention.profiles.slice().sort((a,b) => (a.last + a.first).localeCompare(b.last + b.first,'hr'));
  const byId = new Map(profiles.map(p => [p.id,p]));
  const name = p => p ? `${p.first} ${p.last}` : '';
  return workbook([
    ['Pregled', [['Pokazatelj','Ovaj mjesec','Ova godina','Ukupno'],...periodFields.map(([label,key]) => [label,month[key],year[key],total[key]]),['Datum izvještaja','','',today],['Aktivni klijenti','','',clients.active],['Arhivirani klijenti','','',clients.archived],['Prosječno plaćeno članstvo (dani)','','',retention.averagePaidDays],['Prosjek bivših članova (dani)','','',retention.averageFormerDays],['Uplate = potvrđene članarine'],['Plaćeni dani = zbroj razdoblja plaćenih članarina do danas ili arhiviranja']]],
    ['Klijenti', [['Ime','Prezime','Korisničko ime','E-pošta','Telefon','Datum rođenja','Datum upisa','Izvor','Detalji izvora','Status','Plan','Prva plaćena članarina','Završetak zadnje članarine','Članarine ukupno','Uplate','Neplaćene','Plaćeni dani','Raspon članstva (dani)','Datum odlaska','Razlog odlaska','Detalji odlaska'],...profiles.map(p => [p.first,p.last,p.username,p.email,p.phone,p.birth,p.joinedAt,p.referralSource,p.referralDetail,p.status,p.plan,p.firstPaid,p.lastMembershipEnd,p.totalMemberships,p.paidMemberships,p.unpaidMemberships,p.paidDays,p.durationDays,p.departedAt,p.departureReason,p.departureDetail])]],
    ['Mjesečno', [['Mjesec',...periodFields.map(([label]) => label)],...allMonths.map(m => [m.month,...periodFields.map(([,key]) => m[key])])]],
    ['Članarine', [['Klijent','Korisničko ime','Početak','Istek','Plan','Status uplate','Zadnja promjena uplate'],...db.memberships.filter(m => byId.has(m.clientId)).sort((a,b) => a.start.localeCompare(b.start)).map(m => [name(byId.get(m.clientId)),byId.get(m.clientId).username,m.start,m.end,m.plan,m.paid === true ? 'Plaćeno' : 'Neplaćeno',m.paymentChangedAt || ''])]],
    ['Odlasci', [['Klijent','Korisničko ime','Datum','Razlog','Detalji'],...profiles.flatMap(p => p.departures.map(e => [name(p),p.username,e.day,e.reason || 'Nepoznato',e.detail || '']))]],
    ['Izvori i razlozi', [['Vrsta','Kategorija','Broj'],...retention.sources.map(([label,n]) => ['Izvor',label,n]),...retention.reasons.map(([label,n]) => ['Razlog odlaska',label,n]),...retention.durationGroups.map(([label,n]) => ['Trajanje članstva',label,n])]]
  ]);
}
