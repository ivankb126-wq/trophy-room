import { NPSSO_URL, SECRETS_URL, SYNC_WORKFLOW_URL } from '../config.ts';

export function RenewTokenPage() {
  return (
    <main class="page howto">
      <a class="back" href="#/" aria-label="Back">
        ‹
      </a>
      <h1>Renew your PSN token</h1>
      <p class="subtitle">
        Trophy sync signs in to PlayStation with a token called NPSSO. Sony makes it expire about every two months. Getting a new one takes
        about 2 minutes and works on the iPhone.
      </p>
      <ol>
        <li>
          In Safari, go to <a href="https://www.playstation.com">playstation.com</a> and sign in. If you are already signed in, sign out and
          in again.
        </li>
        <li>
          In the same Safari, open <a href={NPSSO_URL}>this Sony page</a>. It shows a short text like <code>{'{"npsso":"abc...xyz"}'}</code>.
        </li>
        <li>Copy only the 64 letters and numbers between the last pair of quote marks.</li>
        <li>
          Open the <a href={SECRETS_URL}>repository secrets page</a> on GitHub. Tap the pencil next to <b>PSN_NPSSO</b> (or{' '}
          <b>New repository secret</b> the first time, with the name <b>PSN_NPSSO</b>), paste the value and save.
        </li>
        <li>
          Open the <a href={SYNC_WORKFLOW_URL}>sync page</a> and tap <b>Run workflow</b>. After about 3 minutes, close Trophy Room and open it again.
        </li>
      </ol>
      <p class="subtitle">Never paste the token into a chat, an email or a file. It works like a password for your PlayStation account.</p>
    </main>
  );
}
