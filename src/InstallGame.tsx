import { useRef } from 'react';
import { assetUrl } from './game/assets';

export function installed() {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone ||
    matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
  );
}

export async function saveOffline(setStatus: (status: string) => void) {
  try {
    const registration = await navigator.serviceWorker.register(assetUrl('sw.js'));
    const worker = registration.installing;
    if (!registration.active && worker) {
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant' && !registration.active) setStatus('Online only');
      });
    }
    await navigator.serviceWorker.ready;
    setStatus('Ready offline');
  } catch (error) {
    setStatus('Online only');
    console.warn('Offline play unavailable', error);
  }
}

export function InstallGame({ status }: { status: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (installed())
    return import.meta.env.PROD ? (
      <span className="offline-status" role="status">
        {status}
      </span>
    ) : null;

  return (
    <>
      <button type="button" className="install-game" onClick={() => dialog.current?.showModal()}>
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5" />
        </svg>
        Install game
      </button>
      <dialog className="install-help" ref={dialog} aria-labelledby="install-title">
        <h2 id="install-title">
          <img src={assetUrl('icon-180.png')} alt="" width="44" height="44" />
          Install StickArcade
        </h2>
        {ios ? (
          <ol>
            <li>
              In Safari, tap <strong>Share</strong> in the page menu.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>.
            </li>
            <li>
              Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.
            </li>
          </ol>
        ) : (
          <p>
            Open your browser menu and choose <strong>Install app</strong> or{' '}
            <strong>Add to Home screen</strong>.
          </p>
        )}
        <p>
          Launch from the icon while online. Wait for <strong>Ready offline</strong> before disconnecting.
        </p>
        <form method="dialog">
          <button>Got it</button>
        </form>
      </dialog>
    </>
  );
}
