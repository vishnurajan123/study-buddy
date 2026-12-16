import { addDays, lastDays, streak } from './days.ts';

describe('addDays', () => {
  it('crosses months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29'); // 2028 is a leap year
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // a summer-time day is still one day
  });
});

describe('lastDays', () => {
  it('lists n days ending today, oldest first', () => {
    expect(lastDays('2026-12-16', 3)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16']);
  });
});

describe('streak', () => {
  const today = '2026-12-16';

  it('counts days in a row ending today', () => {
    expect(streak(['2026-12-14', '2026-12-15', '2026-12-16'], today)).toEqual({ days: 3, studiedToday: true });
  });

  it('keeps yesterday\'s streak while today is not over', () => {
    expect(streak(['2026-12-14', '2026-12-15'], today)).toEqual({ days: 2, studiedToday: false });
  });

  it('stops at a missed day', () => {
    expect(streak(['2026-12-12', '2026-12-13', '2026-12-15', '2026-12-16'], today)).toEqual({ days: 2, studiedToday: true });
    expect(streak(['2026-12-13', '2026-12-14'], today)).toEqual({ days: 0, studiedToday: false }); // yesterday missed
    expect(streak([], today)).toEqual({ days: 0, studiedToday: false });
  });
});
