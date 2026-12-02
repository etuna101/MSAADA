import type { ServiceHoursConfig } from '@msaada/shared';

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const DAY_NAMES = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function getLocalParts(
  date: Date,
  timeZone: string,
): { weekday: number; hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const weekdayStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minuteStr = parts.find((p) => p.type === 'minute')?.value ?? '0';

  return {
    weekday: WEEKDAY_MAP[weekdayStr] ?? 1,
    hour: Number(hourStr) % 24,
    minute: Number(minuteStr),
  };
}

function formatTimeLabel(hour: number, minute: number): string {
  const period = hour >= 12 ? 'pm' : 'am';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const minPart = minute === 0 ? '' : `:${String(minute).padStart(2, '0')}`;
  return `${h12}${minPart}${period}`;
}

export function checkServiceHours(
  config: ServiceHoursConfig,
  now: Date = new Date(),
): { isOpen: boolean; nextOpeningLabel: string } {
  const local = getLocalParts(now, config.timezone || 'Africa/Nairobi');
  const currentMins = local.hour * 60 + local.minute;
  const openMins = config.openHour * 60 + config.openMinute;
  const closeMins = config.closeHour * 60 + config.closeMinute;

  const isOpenDay = config.days.includes(local.weekday);
  const isOpen = isOpenDay && currentMins >= openMins && currentMins < closeMins;

  if (isOpen) {
    return { isOpen: true, nextOpeningLabel: config.displayLabel };
  }

  const openTimeLabel = formatTimeLabel(config.openHour, config.openMinute);

  if (isOpenDay && currentMins < openMins) {
    return { isOpen: false, nextOpeningLabel: `today at ${openTimeLabel}` };
  }

  // Find next configured open day
  for (let offset = 1; offset <= 7; offset++) {
    const candidateDay = ((local.weekday - 1 + offset) % 7) + 1;
    if (config.days.includes(candidateDay)) {
      const dayLabel = offset === 1 ? 'tomorrow' : `on ${DAY_NAMES[candidateDay] ?? 'Monday'}`;
      return { isOpen: false, nextOpeningLabel: `${dayLabel} at ${openTimeLabel}` };
    }
  }

  return { isOpen: false, nextOpeningLabel: `during service hours (${config.displayLabel})` };
}
