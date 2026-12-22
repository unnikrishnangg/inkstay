import { ToolIcon } from '../../components/Icon';
import type { PageSizeChoice } from '@inkstay/core';
import { useEffect, useRef, useState } from 'react';
import { imagesToPdfFiles } from '../../workers/core-client';
import { failureMessage } from '../messages';
import { Choice } from '../shared/Choice';
import { pdfOutput, RunAction } from '../shared/RunAction';
import { Workspace } from '../shared/Workspace';

interface Shot {
  readonly id: number;
  readonly file: File;
  readonly url: string;
}

type Camera =
  | { readonly state: 'off' }
  | { readonly state: 'starting' }
  | { readonly state: 'on'; readonly stream: MediaStream }
  | { readonly state: 'failed'; readonly message: string };

/**
 * Photograph paper pages with the device's camera and make them into a PDF. The video never
 * leaves the browser: frames are drawn onto a canvas in this tab.
 */
export default function ScanTool() {
  const [camera, setCamera] = useState<Camera>({ state: 'off' });
  const [shots, setShots] = useState<readonly Shot[]>([]);
  const [look, setLook] = useState<'document' | 'photo'>('document');
  const [size, setSize] = useState<PageSizeChoice>('a4');
  const [announcement, setAnnouncement] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const nextId = useRef(1);
  const urls = useRef(new Set<string>());

  // Stop the camera and free previews when leaving the tool.
  useEffect(() => {
    const live = urls.current;
    return () => {
      for (const url of live) URL.revokeObjectURL(url);
    };
  }, []);
  useEffect(() => {
    if (camera.state !== 'on') return;
    const element = video.current;
    if (element) {
      element.srcObject = camera.stream;
      void element.play().catch(() => undefined);
    }
    return () => camera.stream.getTracks().forEach((track) => track.stop());
  }, [camera]);

  async function start() {
    setCamera({ state: 'starting' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 2560 },
          height: { ideal: 1920 },
        },
        audio: false,
      });
      setCamera({ state: 'on', stream });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setCamera({
        state: 'failed',
        message:
          name === 'NotAllowedError'
            ? 'The browser wasn’t allowed to use the camera. Allow it in this site’s settings, or use Images to PDF with photos you’ve already taken.'
            : name === 'NotFoundError'
              ? 'No camera was found on this device. Use Images to PDF with photos instead.'
              : 'The camera couldn’t be started. Close other apps using it and try again.',
      });
    }
  }

  async function capture() {
    const element = video.current;
    if (!element || element.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    // "Document" makes paper whiter and text darker, like a scanner.
    if (look === 'document') context.filter = 'grayscale(1) contrast(1.45) brightness(1.12)';
    context.drawImage(element, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.88),
    );
    if (!blob) return;
    const id = nextId.current++;
    const file = new File([blob], `scan-${id}.jpg`, { type: 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    setShots((all) => [...all, { id, file, url }]);
    setAnnouncement(`Page ${shots.length + 1} captured.`);
  }

  function remove(shot: Shot) {
    URL.revokeObjectURL(shot.url);
    urls.current.delete(shot.url);
    setShots((all) => all.filter((s) => s.id !== shot.id));
  }

  function move(index: number, by: -1 | 1) {
    setShots((all) => {
      const shot = all[index];
      const target = index + by;
      if (!shot || target < 0 || target >= all.length) return all;
      const next = all.filter((_, i) => i !== index);
      next.splice(target, 0, shot);
      return next;
    });
  }

  return (
    <div className="workspace" data-state="ready">
      <Workspace
        stageLabel="Camera and pages"
        stage={
          <>
            <div className="scan">
              {camera.state === 'on' ? (
                <>
                  <video
                    ref={video}
                    className="scan__video"
                    playsInline
                    muted
                    aria-label="Camera preview"
                  />
                  <div className="toolbar">
                    <button type="button" className="primary-button" onClick={() => void capture()}>
                      Take photo of page {shots.length + 1}
                    </button>
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() => setCamera({ state: 'off' })}
                    >
                      Turn camera off
                    </button>
                  </div>
                </>
              ) : (
                <div className="run scan__start">
                  <ToolIcon id="scan" size={40} className="scan__mark" />
                  <button
                    type="button"
                    className="primary-button"
                    disabled={camera.state === 'starting'}
                    onClick={() => void start()}
                  >
                    {camera.state === 'starting' ? 'Starting the camera…' : 'Start the camera'}
                  </button>
                  <p className="run__note">
                    The video stays in this tab. Nothing is recorded or uploaded.
                  </p>
                </div>
              )}
              {camera.state === 'failed' && (
                <div className="summary summary--error" role="alert">
                  <p>{camera.message}</p>
                </div>
              )}
            </div>
            {shots.length > 0 && (
              <section aria-labelledby="scan-pages">
                <h2 id="scan-pages" className="options__title">
                  Pages
                </h2>
                <ol className="file-list">
                  {shots.map((shot, index) => (
                    <li key={shot.id} className="file-list__item">
                      <img className="file-list__thumb" src={shot.url} alt="" />
                      <div className="file-list__file">
                        <span className="file-list__name">Page {index + 1}</span>
                      </div>
                      <div className="file-list__actions">
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => move(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move page ${index + 1} up`}
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => move(index, 1)}
                          disabled={index === shots.length - 1}
                          aria-label={`Move page ${index + 1} down`}
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => remove(shot)}
                          aria-label={`Remove page ${index + 1}`}
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        }
        panel={
          <div className="options">
            <Choice
              legend="Look"
              value={look}
              onChange={setLook}
              options={[
                { value: 'document', label: 'Document (black and white, crisp)' },
                { value: 'photo', label: 'Photo (colour, as seen)' },
              ]}
            />
            {shots.length > 0 ? (
              <>
                <Choice
                  legend="Page size"
                  value={size}
                  onChange={setSize}
                  options={[
                    { value: 'a4', label: 'A4' },
                    { value: 'letter', label: 'US Letter' },
                    { value: 'fit', label: 'Same as each photo' },
                  ]}
                />
                <RunAction
                  label={`Make a PDF of ${shots.length} page${shots.length === 1 ? '' : 's'}`}
                  workingLabel="Making the PDF…"
                  run={async () => {
                    const result = await imagesToPdfFiles(
                      shots.map((s) => s.file),
                      { pageSize: size, margin: 0 },
                    );
                    if (!result.ok) return { ok: false, message: failureMessage(result) };
                    return { ok: true, output: pdfOutput(result.bytes, 'scan.pdf', shots.length) };
                  }}
                />
              </>
            ) : (
              <p className="options__note">
                Take a photo of each page. They’ll appear here in order.
              </p>
            )}
          </div>
        }
      />
      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
