import { memo, useEffect, useRef, useState } from "react";

const VIDEO_SRC =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_104036_bd6924f6-3c8e-417e-8465-6d03c8c2e9e6.mp4";
const POSTER_SRC =
  "https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/82e7eb55-c65f-490a-99b5-f3d1cad54200.webp";

const FADE_SECONDS = 0.9;
const HAVE_CURRENT_DATA = 2;

type VideoSlot = "a" | "b";

async function safePlayAsync(video: HTMLVideoElement): Promise<boolean> {
  try {
    const promise = video.play();
    if (promise && typeof promise.then === "function") {
      await promise;
    }
    return !video.paused;
  } catch {
    // Ignore autoplay restrictions in headless/test environments.
    return false;
  }
}

function seekToStart(video: HTMLVideoElement): void {
  try {
    if (video.currentTime !== 0) {
      video.currentTime = 0;
    }
  } catch {
    // Ignore if media is not seekable yet.
  }
}

export const GlobeBackdrop = memo(function GlobeBackdrop() {
  const [activeSlot, setActiveSlot] = useState<VideoSlot>("a");
  const videoARef = useRef<HTMLVideoElement | null>(null);
  const videoBRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const a = videoARef.current;
    const b = videoBRef.current;
    if (!a || !b) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      a.removeAttribute("autoplay");
      a.pause();
      b.pause();
      seekToStart(a);
      return;
    }

    let disposed = false;
    let cur: HTMLVideoElement = a;
    let nxt: HTMLVideoElement = b;
    let swapping = false;
    let swapTimer: number | undefined;

    const clearSwapTimer = () => {
      if (swapTimer !== undefined) {
        window.clearTimeout(swapTimer);
        swapTimer = undefined;
      }
    };

    const performSwap = async () => {
      if (disposed || swapping || nxt.readyState < HAVE_CURRENT_DATA) return;

      swapping = true;
      const out = cur;
      const incoming = nxt;
      const incomingSlot: VideoSlot = incoming === a ? "a" : "b";

      seekToStart(incoming);
      const started = await safePlayAsync(incoming);
      if (disposed) return;

      if (!started || incoming.paused) {
        swapping = false;
        return;
      }

      cur = incoming;
      nxt = out;
      setActiveSlot(incomingSlot);

      clearSwapTimer();
      swapTimer = window.setTimeout(
        () => {
          swapTimer = undefined;
          if (disposed) return;

          if (out !== cur && !cur.paused) {
            out.pause();
            seekToStart(out);
          }
          swapping = false;
        },
        FADE_SECONDS * 1000 + 100,
      );
    };

    void safePlayAsync(a);

    const onTimeUpdate = (event: Event) => {
      if (disposed || swapping || event.currentTarget !== cur) return;
      if (!cur.duration || Number.isNaN(cur.duration)) return;
      if (cur.currentTime <= 0.1 || cur.duration - cur.currentTime > FADE_SECONDS) return;

      void performSwap();
    };

    const onEnded = (event: Event) => {
      if (disposed || swapping || event.currentTarget !== cur) return;
      if (nxt.readyState >= HAVE_CURRENT_DATA) {
        void performSwap();
        return;
      }
      seekToStart(cur);
      void safePlayAsync(cur);
    };

    const onVisibilityChange = () => {
      if (disposed || document.visibilityState !== "visible") return;
      if (cur.paused) {
        void safePlayAsync(cur);
      }
    };

    a.addEventListener("timeupdate", onTimeUpdate);
    b.addEventListener("timeupdate", onTimeUpdate);
    a.addEventListener("ended", onEnded);
    b.addEventListener("ended", onEnded);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      disposed = true;
      clearSwapTimer();
      a.removeEventListener("timeupdate", onTimeUpdate);
      b.removeEventListener("timeupdate", onTimeUpdate);
      a.removeEventListener("ended", onEnded);
      b.removeEventListener("ended", onEnded);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      a.pause();
      b.pause();
    };
  }, []);

  return (
    <div
      className="finlit-bg-stage"
      role="img"
      aria-label="Stylised globe of Earth rendered as a purple dot matrix against a starfield, slowly rotating"
    >
      <div className="finlit-bg">
        <video
          ref={videoARef}
          id="bgVideoA"
          className={activeSlot === "a" ? "finlit-bg-video is-active" : "finlit-bg-video"}
          autoPlay
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          poster={POSTER_SRC}
        >
          <source src={VIDEO_SRC} type="video/mp4" />
        </video>
        <video
          ref={videoBRef}
          id="bgVideoB"
          className={activeSlot === "b" ? "finlit-bg-video is-active" : "finlit-bg-video"}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          poster={POSTER_SRC}
        >
          <source src={VIDEO_SRC} type="video/mp4" />
        </video>
      </div>
      <div className="finlit-bg-scrim" aria-hidden="true" />
    </div>
  );
});
