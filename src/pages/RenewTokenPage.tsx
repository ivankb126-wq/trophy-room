import { useState } from 'preact/hooks';
import { NPSSO_URL, SECRETS_URL, SYNC_WORKFLOW_URL } from '../config.ts';
import { formatDay } from '../lib/games.ts';
import { backFromPage } from '../lib/nav.ts';
import { getSetting, setSetting } from '../lib/store.ts';

export function RenewTokenPage() {
  const [renewedAt, setRenewedAt] = useState(getSetting('tokenRenewedAt'));
  const markRenewed = () => {
    const now = new Date().toISOString();
    setSetting('tokenRenewedAt', now);
    setRenewedAt(now);
  };
  return (
    <main class="page howto">
      <a class="back" href={backFromPage('renew-token')} aria-label="Back">
        ‹
      </a>
      <h1>Renew your PSN token</h1>
      <p class="subtitle">
        Trophy sync signs in to PlayStation with a token called NPSSO. Sony makes it expire about every two months. Getting a new one takes
        about 2 minutes and works on the iPhone.
      </p>
      <ol>
        <li>
          In any browser, go to <a href="https://www.playstation.com">playstation.com</a> and sign in. Do not sign out afterwards, because
          that cancels the token.
        </li>
        <li>
          In the same browser, open <a href={NPSSO_URL}>this Sony page</a>. It shows a short text like <code>{'{"npsso":"abc...xyz"}'}</code>.
        </li>
        <li>Copy all the text on that page. The sync picks out the token by itself.</li>
        <li>
          Open the <a href={SECRETS_URL}>repository secrets page</a> on GitHub. Tap the pencil next to <b>PSN_NPSSO</b> (or{' '}
          <b>New repository secret</b> the first time, with the name <b>PSN_NPSSO</b>), paste the value and save.
        </li>
        <li>
          Open the <a href={SYNC_WORKFLOW_URL}>sync page</a> and tap <b>Run workflow</b>. After about 3 minutes, close Trophy Room and open it again.
        </li>
      </ol>
      <p class="subtitle">Never paste the token into a chat, an email or a file. It works like a password for your PlayStation account.</p>
      <p>When you are done, tap this so the app can remind you before the next one runs out:</p>
      <button type="button" class="button-done wide" onClick={markRenewed}>
        I renewed the token today
      </button>
      <p class="small">{renewedAt ? `Last renewed (or first seen working): ${formatDay(renewedAt)}.` : 'No renewal date saved yet.'}</p>
    </main>
  );
}
