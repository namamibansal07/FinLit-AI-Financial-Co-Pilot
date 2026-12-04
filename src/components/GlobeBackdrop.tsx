import { useEffect, useRef } from "react";

const VIDEO_SRC =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260912_104036_bd6924f6-3c8e-417e-8465-6d03c8c2e9e6.mp4";
const POSTER_SRC =
  "https://d2ol7oe51mr4n9.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/82e7eb75-c65f-490a-99b5-f3d1cad54200.webp";

const FADE_SECONDS = 0.9;

function safePlay(video: HTMLVideoElement): void {
  try {
    const promise = video.play();
    if (promise && typeof promise.catch === "function") {
      promise.catch(() => {});
    }
  } catch {
    // Ignore autoplay restrictions in headless/test environments.
  }
}

export function GlobeBackdrop() {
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
      try {
        a.currentTime = 0;
      } catch {
        // Ignore if media is not seekable yet.
      }
      return;
    }

    let cur: HTMLVideoElement = a;
    let nxt: HTMLVideoElement = b;
    let swapping = false;
    let swapTimer: number | undefined;

    safePlay(a);

    const onTimeUpdate = () => {
      if (swapping || !cur.duration || Number.isNaN(cur.duration)) return;
      if (cur.duration - cur.currentTime > FADE_SECONDS) return;

      swapping = true;
      const out = cur;
      try {
        nxt.currentTime = 0;
      } catch {
        // Ignore seek failure before metadata loads.
      }
      safePlay(nxt);
      nxt.classList.add("is-active");
      out.classList.remove("is-active");
      cur = nxt;
      nxt = out;

      swapTimer = window.setTimeout(
        () => {
          out.pause();
          try {
            out.currentTime = 0;
          } catch {
            // Ignore seek failure.
          }
          swapping = false;
        },
        FADE_SECONDS * 1000 + 100,
      );
    };

    a.addEventListener("timeupdate", onTimeUpdate);
    b.addEventListener("timeupdate", onTimeUpdate);

    return () => {
      a.removeEventListener("timeupdate", onTimeUpdate);
      b.removeEventListener("timeupdate", onTimeUpdate);
      if (swapTimer !== undefined) {
        window.clearTimeout(swapTimer);
      }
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
          className="finlit-bg-video is-active"
          autoPlay
          muted
          loop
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
          className="finlit-bg-video"
          muted
          loop
          playsInline
          preload="metadata"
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
}
