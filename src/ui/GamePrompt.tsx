import { useEffect, useRef, type CSSProperties } from 'react';
import { assetUrl } from '../game/assets';
import { uiSpriteStyle } from '../game/render';

export type PromptKind = 'leave-confirm' | 'name-entry';

export interface GamePromptProps {
  kind: PromptKind;
  defaultName: string;
  scale: number;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

export function GamePrompt({ kind, defaultName, scale, onConfirm, onCancel }: GamePromptProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (kind === 'name-entry') {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else {
      panelRef.current?.focus();
    }
  }, [kind]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return;
      }
      if (
        kind === 'leave-confirm' &&
        event.key === 'Enter' &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        event.stopPropagation();
        onConfirm('yes');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kind, onCancel, onConfirm]);

  const skull = uiSpriteStyle('s_skull', 0, scale * 1.15);
  const isName = kind === 'name-entry';
  const headingId = isName ? 'prompt-name-title' : 'prompt-leave-title';
  const descId = isName ? undefined : 'prompt-leave-desc';

  return (
    <div
      className="prompt-backdrop"
      style={{ '--s': `${scale}px` } as CSSProperties}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`prompt-panel prompt-panel--${kind}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={descId}
      >
        {skull && (
          <span
            className="prompt-skull"
            aria-hidden="true"
            style={{
              width: skull.width,
              height: skull.height,
              backgroundImage: `url(${assetUrl(skull.file)})`,
              backgroundSize: skull.backgroundSize,
              backgroundPosition: skull.backgroundPosition,
            }}
          />
        )}
        <form
          className="prompt-form"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm(isName ? inputRef.current?.value ?? '' : 'yes');
          }}
        >
          {isName ? (
            <>
              <label id={headingId} htmlFor="player-name" className="prompt-title">
                Your name is:
              </label>
              <input
                id="player-name"
                ref={inputRef}
                className="prompt-input"
                type="text"
                defaultValue={defaultName}
                maxLength={80}
                autoComplete="nickname"
                spellCheck={false}
                placeholder="Player"
              />
            </>
          ) : (
            <>
              <h2 id={headingId} className="prompt-title prompt-title--danger">
                Leave game?
              </h2>
              <p id={descId} className="prompt-message">
                Are you sure? Your progress will be lost.
              </p>
            </>
          )}
          <div className="prompt-actions">
            <button
              type="submit"
              className="prompt-btn prompt-btn--primary"
            >
              <span className="prompt-btn-face">{isName ? 'OK' : 'Leave'}</span>
            </button>
            <button
              type="button"
              className="prompt-btn prompt-btn--secondary"
              onClick={onCancel}
            >
              <span className="prompt-btn-face">Cancel</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
