// The mail account, as typed in the secrets of the project. Google shows an application password in four groups: the spaces,
// and the invisible characters that come with a copy, are taken away. Returns what is wrong in one word, never the values.
const HIDDEN = /[\s"'\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g;
export function settings({ user = '', password = '', host = '' }) {
  host = host.trim() || 'smtp.gmail.com'; user = user.replace(HIDDEN, ''); const tight = password.replace(HIDDEN, ''), app = /^[a-z]{16}$/i.test(tight);
  const problem = !user && !password ? 'missing' : !/^[^@]+@[^@]+\.[^@]+$/.test(user) ? 'address' : !tight ? 'missing' : host === 'smtp.gmail.com' && !app ? 'password' : '';
  return { host, user, pass: app ? tight : password.trim(), problem };
}
