import { useEffect, useState } from 'react';
import { assessQrImage, qualityThreshold } from './quality';

export function QualityGuide({ active }: { active: boolean }) {
  const [state, setState] = useState<'waiting' | 'loading' | 'apta' | 'no_apta' | 'error'>('waiting');
  useEffect(() => {
    if (!active) return;
    let cancelled = false, running = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    async function sample() {
      if (cancelled || running || !ctx) return;
      const video = document.querySelector<HTMLVideoElement>('#qr-reader video');
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      running = true;
      try {
        // Centre 60% of the short edge, independent of display resolution.
        const side = Math.max(1, Math.floor(Math.min(video.videoWidth, video.videoHeight) * .6));
        canvas.width = side; canvas.height = side;
        ctx.drawImage(video, Math.floor((video.videoWidth - side) / 2), Math.floor((video.videoHeight - side) / 2), side, side, 0, 0, side, side);
        const score = await assessQrImage(ctx.getImageData(0, 0, side, side));
        if (!cancelled) setState(score >= qualityThreshold ? 'apta' : 'no_apta');
      } catch { if (!cancelled) setState('error'); }
      finally { running = false; }
    }
    setState('loading'); void sample();
    const timer = setInterval(() => { void sample(); }, 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [active]);
  const visible = active ? state : 'waiting';
  return <p data-testid="quality-guide" data-quality={visible} aria-live="polite">
    {visible === 'apta' ? 'Captura apta: mantén el QR centrado.'
      : visible === 'no_apta' ? 'Captura no apta: mejora la luz, el enfoque o el encuadre.'
      : visible === 'error' ? 'Guía de imagen no disponible. Puedes seguir escaneando.'
      : visible === 'loading' ? 'Evaluando la imagen en este dispositivo...'
      : 'Activa la cámara para ver la guía de imagen.'}
    <small> Orientación experimental con imágenes sintéticas. No autoriza ni bloquea accesos.</small>
  </p>;
}
