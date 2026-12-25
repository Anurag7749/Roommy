export function tzOffsetMs(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const map = {};
  for (const part of formatter.formatToParts(date)) {
    map[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour) % 24,
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - date.getTime();
}

export function buildIsoPair(startClock, endClock, timeZone = 'Asia/Kolkata') {
  const [sh, sm] = startClock.split(':').map(Number);
  const [eh, em] = endClock.split(':').map(Number);
  const startMinutes = sh * 60 + sm;
  const endMinutes = eh * 60 + em;
  const dayOffset = endMinutes <= startMinutes ? 1 : 0;

  const naiveStart = new Date(Date.UTC(2027, 0, 4, sh, sm, 0));
  const naiveEnd = new Date(Date.UTC(2027, 0, 4 + dayOffset, eh, em, 0));
  const offset = tzOffsetMs(naiveStart, timeZone);

  return {
    startTime: new Date(naiveStart.getTime() - offset).toISOString(),
    endTime: new Date(naiveEnd.getTime() - offset).toISOString(),
  };
}

export function formatClockInTz(iso, timeZone = 'Asia/Kolkata') {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '??:??';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}
