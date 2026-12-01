export type WebcamErrorKind = 'denied' | 'unavailable' | 'in-use' | 'unsupported' | 'error';

export class WebcamError extends Error {
  constructor(
    public kind: WebcamErrorKind,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Owns the camera stream and a hidden <video> element. Knows nothing about
 * hand tracking. Camera permission is only requested when start() is called.
 */
class WebcamManagerImpl {
  readonly video: HTMLVideoElement | null =
    typeof document !== 'undefined' ? document.createElement('video') : null;
  private stream: MediaStream | null = null;
  private endedListeners = new Set<() => void>();

  constructor() {
    if (this.video) {
      this.video.muted = true;
      this.video.playsInline = true;
      this.video.autoplay = true;
      this.video.setAttribute('playsinline', '');
    }
  }

  get active() {
    return !!this.stream && this.stream.getVideoTracks().some((t) => t.readyState === 'live');
  }

  get mediaStream() {
    return this.stream;
  }

  onEnded(fn: () => void) {
    this.endedListeners.add(fn);
    return () => {
      this.endedListeners.delete(fn);
    };
  }

  async start(deviceId?: string | null): Promise<HTMLVideoElement> {
    if (!this.video) throw new WebcamError('unsupported', 'No document available.');
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw new WebcamError('unsupported', 'The camera needs a secure page. Open the game on https:// or localhost.');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new WebcamError('unsupported', 'This browser cannot access a camera.');
    }
    if (this.active) return this.video;

    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }),
      },
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      throw this.mapError(err);
    }

    for (const track of this.stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        this.stop();
        for (const fn of this.endedListeners) fn();
      });
    }

    // Some mobile browsers (iOS Safari) only deliver frames from a video that is in the page.
    if (!this.video.isConnected && document.body) {
      Object.assign(this.video.style, { position: 'fixed', left: '0', top: '0', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none', zIndex: '-1' });
      this.video.setAttribute('aria-hidden', 'true');
      document.body.appendChild(this.video);
    }
    this.video.srcObject = this.stream;
    try {
      await this.video.play();
    } catch {
      // Autoplay may be deferred until metadata loads; wait for it.
    }
    if (this.video.readyState < 2) {
      await new Promise<void>((resolve, reject) => {
        const v = this.video!;
        const timer = window.setTimeout(() => reject(new WebcamError('error', 'The camera did not start in time.')), 8000);
        v.addEventListener(
          'loadeddata',
          () => {
            window.clearTimeout(timer);
            void v.play().catch(() => undefined);
            resolve();
          },
          { once: true },
        );
      });
    }
    return this.video;
  }

  stop() {
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
    }
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }

  async listDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'videoinput');
  }

  private mapError(err: unknown): WebcamError {
    const name = (err as { name?: string })?.name ?? '';
    switch (name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return new WebcamError(
          'denied',
          'Camera access was blocked. Allow the camera in your browser’s site settings, then try again. Keyboard casting still works.',
        );
      case 'NotFoundError':
      case 'OverconstrainedError':
      case 'DevicesNotFoundError':
        return new WebcamError('unavailable', 'No camera was found. Connect a webcam, or keep playing with keyboard casting.');
      case 'NotReadableError':
      case 'TrackStartError':
      case 'AbortError':
        return new WebcamError('in-use', 'The camera is busy. Close other apps or tabs using it, then try again.');
      default:
        return new WebcamError('error', `The camera could not start (${name || 'unknown error'}).`);
    }
  }
}

export const WebcamManager = new WebcamManagerImpl();
