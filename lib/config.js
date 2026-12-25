// Everything about the event that isn't a task. Sent to the page only after sign-in.
export const TZ = 'Asia/Jerusalem';

export const EVENT = {
  title: "Yonasan's bar mitzvah",
  date: '2027-05-22',
  sheet: 'https://claude.ai/artifact/ThVdhuUHevzhmE1MH5Af9R',
};

export const PHASES = [
  { id: 1, name: 'Decide' },
  { id: 2, name: 'Book' },
  { id: 3, name: 'Design and order' },
  { id: 4, name: 'Invite and prepare' },
  { id: 5, name: 'Finalize' },
  { id: 6, name: 'Bar mitzvah week' },
  { id: 7, name: 'After' },
];

export const STATUSES = ['todo', 'doing', 'waiting', 'done'];

export const KEY_DATES = [
  { date: '2027-03-23', name: 'Purim' },
  { date: '2027-04-21', name: 'Pesach begins in the evening' },
  { date: '2027-04-28', name: 'Pesach ends' },
  { date: '2027-05-04', name: 'Yom HaShoah' },
  { date: '2027-05-11', name: 'Yom HaZikaron' },
  { date: '2027-05-12', name: 'Yom HaAtzmaut' },
  { date: '2027-05-21', name: 'Friday party, then Shabbat at about 7:13 PM' },
  { date: '2027-05-22', name: 'Bar mitzvah, Shabbat Behar' },
  { date: '2027-05-25', name: 'Lag BaOmer' },
  { date: '2027-06-10', name: 'Shavuot begins in the evening' },
];

// Yom tov in Israel (no email is sent on these days or on Shabbat).
export const YOM_TOV = [
  '2027-04-22', '2027-04-28', '2027-06-11', '2027-10-02', '2027-10-03',
  '2027-10-11', '2027-10-16', '2027-10-23',
];

// The two people who can sign in, from environment variables.
export function members(env = process.env) {
  return [1, 2]
    .map((n) => ({
      id: `m${n}`,
      name: (env[`MEMBER${n}_NAME`] || '').trim(),
      email: (env[`MEMBER${n}_EMAIL`] || '').trim().toLowerCase(),
      password: env[`MEMBER${n}_PASSWORD`] || '',
    }))
    .filter((m) => m.name && m.email);
}
export const publicMembers = (env) => members(env).map(({ id, name }) => ({ id, name }));
