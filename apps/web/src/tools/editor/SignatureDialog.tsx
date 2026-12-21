import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { canvasToPng, trimToInk, typedSignature } from './drawing';
import { deleteSignature, listSignatures, saveSignature, type SavedSignature } from './signatures';

export interface Signature {
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
}

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSign: (signature: Signature) => void;
}

/**
 * Make a signature by drawing (mouse, finger or pen) or by typing a name. The native <dialog>
 * keeps keyboard focus inside while open and closes with Escape.
 */
export function SignatureDialog({ open, onClose, onSign }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'type' | 'draw'>('type');
  const [name, setName] = useState('');
  const [remember, setRemember] = useState(false);
  const [saved, setSaved] = useState<readonly (SavedSignature & { url: string })[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const pad = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      void listSignatures().then((list) =>
        setSaved(
          list.map((s) => ({
            ...s,
            url: URL.createObjectURL(
              new Blob([s.png as Uint8Array<ArrayBuffer>], { type: 'image/png' }),
            ),
          })),
        ),
      );
    }
    if (!open && element.open) element.close();
  }, [open]);

  useEffect(() => () => saved.forEach((s) => URL.revokeObjectURL(s.url)), [saved]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * canvas.width,
      y: ((event.clientY - box.top) / box.height) * canvas.height,
    };
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = point(event);
    context.lineWidth = 5;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#0f1733';
    context.beginPath();
    context.moveTo(x, y);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const context = event.currentTarget.getContext('2d');
    const { x, y } = point(event);
    context?.lineTo(x, y);
    context?.stroke();
    setHasInk(true);
  }

  function clearPad() {
    const canvas = pad.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  }

  async function finish() {
    setProblem(null);
    let signature: Signature | null = null;
    if (mode === 'type') {
      signature = name.trim() ? await typedSignature(name.trim()) : null;
    } else if (pad.current) {
      const trimmed = trimToInk(pad.current);
      if (trimmed)
        signature = {
          png: await canvasToPng(trimmed),
          width: trimmed.width,
          height: trimmed.height,
        };
    }
    if (!signature) {
      setProblem(mode === 'type' ? 'Type your name first.' : 'Draw your signature first.');
      return;
    }
    if (remember) await saveSignature(signature.png).catch(() => undefined);
    onSign(signature);
  }

  async function pickSaved(signature: SavedSignature & { url: string }) {
    const image = new Image();
    image.src = signature.url;
    await image.decode();
    onSign({ png: signature.png, width: image.naturalWidth, height: image.naturalHeight });
  }

  return (
    <dialog ref={dialog} className="sign-dialog" aria-labelledby="sign-title" onClose={onClose}>
      <h2 id="sign-title" className="sign-dialog__title">
        Your signature
      </h2>

      {saved.length > 0 && (
        <section aria-label="Saved signatures" className="sign-dialog__saved">
          <p className="options__note">Saved on this device:</p>
          <ul className="sign-dialog__saved-list">
            {saved.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="sign-dialog__saved-use"
                  onClick={() => void pickSaved(s)}
                >
                  <img src={s.url} alt={`Saved signature ${i + 1}`} />
                </button>
                <button
                  type="button"
                  className="quiet-button"
                  aria-label={`Forget saved signature ${i + 1}`}
                  onClick={() =>
                    void deleteSignature(s.id).then(() =>
                      setSaved((all) => all.filter((x) => x.id !== s.id)),
                    )
                  }
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="toolbar" role="group" aria-label="How to sign">
        <button
          type="button"
          className="quiet-button"
          aria-pressed={mode === 'type'}
          onClick={() => setMode('type')}
        >
          Type
        </button>
        <button
          type="button"
          className="quiet-button"
          aria-pressed={mode === 'draw'}
          onClick={() => setMode('draw')}
        >
          Draw
        </button>
      </div>

      {mode === 'type' ? (
        <div className="line-field">
          <label className="line-field__label" htmlFor="sign-name">
            Your name
          </label>
          <input
            id="sign-name"
            className="line-field__input"
            value={name}
            autoComplete="name"
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <p className="sign-dialog__preview" aria-hidden="true">
            {name || 'Your name'}
          </p>
        </div>
      ) : (
        <div>
          <canvas
            ref={pad}
            className="sign-dialog__pad"
            width={900}
            height={300}
            aria-label="Signature pad: draw with a mouse, finger or pen"
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={() => (drawing.current = false)}
            onPointerCancel={() => (drawing.current = false)}
          />
          <button type="button" className="quiet-button" onClick={clearPad} disabled={!hasInk}>
            Clear
          </button>
        </div>
      )}

      <label className="choice__option">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.currentTarget.checked)}
        />
        <span>Remember on this device (anyone using this browser could use it)</span>
      </label>
      {problem && (
        <p className="line-field__hint" data-error role="alert">
          {problem}
        </p>
      )}
      <div className="run">
        <button type="button" className="primary-button" onClick={() => void finish()}>
          Use this signature
        </button>
        <button type="button" className="quiet-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </dialog>
  );
}
