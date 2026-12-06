// Builds a calendar file (.ics) for card payment reminders. Opening the file
// adds the events to Apple Calendar or any other calendar app, which then
// sends the reminders. Ledgey itself has no server to send them.

function esc(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function stamp(d) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function nextDay(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

// Lines longer than 75 octets are folded, as the format requires.
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 73) { out.push(rest.slice(0, 73)); rest = ' ' + rest.slice(73); }
  out.push(rest);
  return out.join('\r\n');
}

// events: [{ uid, date: 'YYYY-MM-DD', title, notes, alarmDays: [3, 0] }]
// Each event is all-day on its date. Each alarm fires at 9 AM that many days before.
export function buildICS(events, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ledgey//Card payments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${e.date.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${nextDay(e.date)}`,
      `SUMMARY:${esc(e.title)}`,
    );
    if (e.notes) lines.push(`DESCRIPTION:${esc(e.notes)}`);
    lines.push('TRANSP:TRANSPARENT');
    for (const days of e.alarmDays || []) {
      // All-day events start at midnight, so 9 AM n days before is -P(n)D plus 9 hours.
      const trigger = days > 0 ? `-P${days - 1}DT15H` : 'PT9H';
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

// A link that opens Google Calendar's new-event page, filled in. The person
// picks which of their calendars it goes in, including a shared one, and
// saves it. Google applies that calendar's default notifications; a link
// can't set reminders reliably, so none are passed.
export function googleCalendarUrl(e) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${e.date.replace(/-/g, '')}/${nextDay(e.date)}`,
    details: e.notes || '',
    crm: 'AVAILABLE',
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}
