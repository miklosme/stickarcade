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

function UiSprite({ name, scale, className }: { name: string; scale: number; className?: string }) {
  const s = uiSpriteStyle(name, 0, scale);
  if (!s) return null;
  return (
    <span
      className={className ? `ui-sprite ${className}` : 'ui-sprite'}
      aria-hidden="true"
      style={{
        width: s.width,
        height: s.height,
        backgroundImage: `url(${assetUrl(s.file)})`,
        backgroundSize: s.backgroundSize,
        backgroundPosition: s.backgroundPosition,
      }}
    />
  );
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
      // An Enter held from the menu button that opened the prompt auto-repeats: it must never confirm
      // (leave the game, or submit the name) by itself. Only a fresh press counts.
      if (event.key === 'Enter' && event.repeat) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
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
    // capture: runs before the focused input or button can act on a repeated Enter
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [kind, onCancel, onConfirm]);

  const isName = kind === 'name-entry';
  const headingId = isName ? 'prompt-name-title' : 'prompt-leave-title';
  const descId = isName ? undefined : 'prompt-leave-desc';
  const boardSprite = uiSpriteStyle('s_prompt_panel', 0, scale * 1.05);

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
        <form
          className="prompt-form"
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm(isName ? inputRef.current?.value ?? '' : 'yes');
          }}
        >
          {isName ? (
            <label id={headingId} htmlFor="player-name" className="prompt-heading">
              <span className="sr-only">Your name is:</span>
              <UiSprite name="s_text_your_name" scale={scale * 1.05} />
            </label>
          ) : (
            <h2 id={headingId} className="prompt-heading">
              <span className="sr-only">Leave game?</span>
              <UiSprite name="s_text_leave_title" scale={scale * 1.1} />
            </h2>
          )}

          <div
            className="prompt-board"
            style={
              boardSprite
                ? {
                    width: boardSprite.width,
                    height: boardSprite.height,
                  }
                : undefined
            }
          >
            {boardSprite && (
              <span
                className="ui-sprite prompt-board-bg"
                aria-hidden="true"
                style={{
                  width: boardSprite.width,
                  height: boardSprite.height,
                  backgroundImage: `url(${assetUrl(boardSprite.file)})`,
                  backgroundSize: boardSprite.backgroundSize,
                  backgroundPosition: boardSprite.backgroundPosition,
                }}
              />
            )}
            <div className="prompt-board-content">
              {isName ? (
                <div className="prompt-input-slot">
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
                    aria-describedby="prompt-name-note"
                  />
                </div>
              ) : (
                <p id={descId} className="prompt-body">
                  <span className="sr-only">Are you sure? Your progress will be lost.</span>
                  <UiSprite name="s_text_leave_body" scale={scale * 1.04} />
                </p>
              )}
            </div>
          </div>

          {/* Names go to the analytics with the score, for the hand-approved global board
              (SCOREBOARD.md): the player is told before typing one. */}
          {isName && (
            <p id="prompt-name-note" className="prompt-note">
              Top scores may be shown on the global scoreboard.
            </p>
          )}

          <div className="prompt-actions">
            <button
              type="submit"
              className="prompt-sprite-btn"
              aria-label={isName ? 'OK' : 'Leave'}
            >
              <UiSprite name={isName ? 's_button_ok' : 's_button_leave'} scale={scale * 0.86} />
            </button>
            {/* The name prompt has only OK: the original's Cancel (from the system text box) saved
                the generated player name, the same as OK with an empty field. Escape still does. */}
            {!isName && (
              <button
                type="button"
                className="prompt-sprite-btn"
                aria-label="Cancel"
                onClick={onCancel}
              >
                <UiSprite name="s_button_cancel" scale={scale * 0.86} />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
