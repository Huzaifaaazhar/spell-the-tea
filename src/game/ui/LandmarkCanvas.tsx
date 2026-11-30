import { useEffect, useRef } from 'react';
import { HandTrackingService } from '../tracking/HandTrackingService';
import { WebcamManager } from '../tracking/WebcamManager';
import { HAND_CONNECTIONS } from '../tracking/types';
import { GestureEngine } from '../gestures/GestureEngine';
import { POSE_LABELS } from '../gestures/poseClassifier';

/**
 * Draws the mirrored webcam image with tracked landmarks. Runs its own rAF
 * loop and reads tracking data directly — no React re-renders per frame.
 */
export function LandmarkCanvas({ width, height, showLabels = true, dimVideo = 0.55 }: { width: number; height: number; showLabels?: boolean; dimVideo?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#0b0820';
      ctx.fillRect(0, 0, w, h);
      const video = WebcamManager.video;
      if (video && WebcamManager.active && video.readyState >= 2) {
        // Cover-fit and mirror.
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;
        const scale = Math.max(w / vw, h / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.save();
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, (w - dw) / 2, (h - dh) / 2, dw, dh);
        ctx.restore();
        ctx.fillStyle = `rgba(11, 8, 32, ${dimVideo})`;
        ctx.fillRect(0, 0, w, h);
        // Landmarks are in mirrored normalised video space; map with the same cover-fit.
        const ox = (w - dw) / 2;
        const oy = (h - dh) / 2;
        const frame = HandTrackingService.latest;
        const snap = GestureEngine.recognizer.snapshot.hands;
        for (const hand of frame.hands) {
          const pts = hand.landmarks.map((p) => [ox + p.x * dw, oy + p.y * dh] as const);
          const alpha = hand.live ? 1 : 0.4;
          ctx.lineWidth = Math.max(2, w / 260);
          ctx.strokeStyle = `rgba(87, 199, 180, ${0.9 * alpha})`;
          ctx.beginPath();
          for (const [a, b] of HAND_CONNECTIONS) {
            ctx.moveTo(pts[a][0], pts[a][1]);
            ctx.lineTo(pts[b][0], pts[b][1]);
          }
          ctx.stroke();
          const r = Math.max(2.5, w / 180);
          pts.forEach(([x, y], i) => {
            ctx.beginPath();
            ctx.fillStyle = [4, 8, 12, 16, 20].includes(i) ? `rgba(255, 154, 46, ${alpha})` : `rgba(243, 231, 207, ${alpha})`;
            ctx.arc(x, y, i === 0 ? r * 1.5 : r, 0, Math.PI * 2);
            ctx.fill();
          });
          if (showLabels) {
            const s = snap[hand.handedness];
            const label = `${hand.handedness === 'Left' ? 'Left hand' : 'Right hand'}${s && s.pose !== 'NONE' ? `: ${POSE_LABELS[s.pose].toLowerCase()}` : ''}`;
            const [wx, wy] = pts[0];
            ctx.font = `600 ${Math.max(12, w / 42)}px "Alegreya Sans", sans-serif`;
            const tw = ctx.measureText(label).width;
            ctx.fillStyle = 'rgba(15, 11, 36, 0.8)';
            ctx.fillRect(wx - tw / 2 - 8, wy + 10, tw + 16, Math.max(20, w / 30));
            ctx.fillStyle = '#f3e7cf';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(label, wx, wy + 13);
          }
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [showLabels, dimVideo]);
  return <canvas ref={ref} width={width} height={height} />;
}
