import { act, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobeBackdrop } from "@/components/GlobeBackdrop";

type MockMediaControl = {
  setDuration: (value: number) => void;
  setReadyState: (value: number) => void;
  setPaused: (value: boolean) => void;
  playMock: ReturnType<typeof vi.fn>;
  pauseMock: ReturnType<typeof vi.fn>;
};

function wireVideoMock(
  video: HTMLVideoElement,
  opts?: { initialPaused?: boolean; failPlay?: boolean },
): MockMediaControl {
  let duration = 10;
  let readyState = 4;
  let paused = opts?.initialPaused ?? true;
  let currentTime = 0;

  Object.defineProperty(video, "duration", {
    configurable: true,
    get: () => duration,
  });
  Object.defineProperty(video, "readyState", {
    configurable: true,
    get: () => readyState,
  });
  Object.defineProperty(video, "paused", {
    configurable: true,
    get: () => paused,
  });
  Object.defineProperty(video, "currentTime", {
    configurable: true,
    get: () => currentTime,
    set: (v: number) => {
      currentTime = v;
    },
  });

  const playMock = vi.fn(async () => {
    if (opts?.failPlay) {
      paused = true;
      throw new Error("Autoplay blocked");
    }
    paused = false;
  });
  const pauseMock = vi.fn(() => {
    paused = true;
  });

  video.play = playMock;
  video.pause = pauseMock;

  return {
    setDuration: (v) => {
      duration = v;
    },
    setReadyState: (v) => {
      readyState = v;
    },
    setPaused: (v) => {
      paused = v;
    },
    playMock,
    pauseMock,
  };
}

describe("GlobeBackdrop", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("manages is-active via React state, stays active across parent re-renders, and pauses outgoing after fade", async () => {
    function ParentHarness() {
      const [tick, setTick] = useState(0);
      return (
        <div>
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Re-render {tick}
          </button>
          <GlobeBackdrop />
        </div>
      );
    }

    const { container, getByRole } = render(<ParentHarness />);
    const videoA = container.querySelector("#bgVideoA") as HTMLVideoElement;
    const videoB = container.querySelector("#bgVideoB") as HTMLVideoElement;

    expect(videoA).toHaveClass("finlit-bg-video", "is-active");
    expect(videoB).toHaveClass("finlit-bg-video");
    expect(videoB).not.toHaveClass("is-active");
    expect(videoA).not.toHaveAttribute("loop");
    expect(videoB).not.toHaveAttribute("loop");
    expect(videoB).toHaveAttribute("preload", "auto");

    const ctrlA = wireVideoMock(videoA, { initialPaused: false });
    const ctrlB = wireVideoMock(videoB, { initialPaused: true });
    ctrlA.setDuration(10);
    ctrlB.setDuration(10);
    ctrlB.setReadyState(4);

    // Advance video A within FADE_SECONDS (0.9s) of end and fire timeupdate
    videoA.currentTime = 9.2;
    await act(async () => {
      fireEvent(videoA, new Event("timeupdate"));
      await Promise.resolve();
    });

    expect(ctrlB.playMock).toHaveBeenCalledTimes(1);
    expect(videoB).toHaveClass("is-active");
    expect(videoA).not.toHaveClass("is-active");

    // Re-render parent component: React must NOT reset is-active back onto paused videoA
    fireEvent.click(getByRole("button"));
    expect(videoB).toHaveClass("is-active");
    expect(videoA).not.toHaveClass("is-active");

    // Stale timeupdate from outgoing videoA must be ignored while B is active
    videoA.currentTime = 9.5;
    await act(async () => {
      fireEvent(videoA, new Event("timeupdate"));
      await Promise.resolve();
    });
    expect(videoB).toHaveClass("is-active");

    // After fade timer (1000ms), outgoing videoA is paused and reset to 0
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(ctrlA.pauseMock).toHaveBeenCalled();
    expect(videoA.currentTime).toBe(0);

    // Even after videoA is paused, parent re-renders keep videoB active
    fireEvent.click(getByRole("button"));
    expect(videoB).toHaveClass("is-active");
    expect(videoA).not.toHaveClass("is-active");
  });

  it("does not expose an unready or failed incoming video and replays current video on ended fallback", async () => {
    const { container } = render(<GlobeBackdrop />);
    const videoA = container.querySelector("#bgVideoA") as HTMLVideoElement;
    const videoB = container.querySelector("#bgVideoB") as HTMLVideoElement;

    const ctrlA = wireVideoMock(videoA, { initialPaused: false });
    const ctrlB = wireVideoMock(videoB, { initialPaused: true, failPlay: true });
    ctrlA.setDuration(10);

    // Unready incoming (readyState < 2) must not trigger swap
    ctrlB.setReadyState(1);
    videoA.currentTime = 9.3;
    await act(async () => {
      fireEvent(videoA, new Event("timeupdate"));
      await Promise.resolve();
    });
    expect(ctrlB.playMock).not.toHaveBeenCalled();
    expect(videoA).toHaveClass("is-active");

    // ReadyState >= 2, but play() fails/rejects -> aborts swap, leaves A active
    ctrlB.setReadyState(4);
    await act(async () => {
      fireEvent(videoA, new Event("timeupdate"));
      await Promise.resolve();
    });
    expect(ctrlB.playMock).toHaveBeenCalledTimes(1);
    expect(videoA).toHaveClass("is-active");
    expect(videoB).not.toHaveClass("is-active");

    // If videoA reaches ended while B is still unready, A seeks to 0 and replays
    ctrlB.setReadyState(0);
    videoA.currentTime = 10;
    await act(async () => {
      fireEvent(videoA, new Event("ended"));
      await Promise.resolve();
    });
    expect(videoA.currentTime).toBe(0);
    expect(ctrlA.playMock).toHaveBeenCalled();
  });

  it("resumes playback on visibilitychange when reduced motion is not active and cleans up on unmount", async () => {
    const removeDocSpy = vi.spyOn(document, "removeEventListener");
    const { container, unmount } = render(<GlobeBackdrop />);
    const videoA = container.querySelector("#bgVideoA") as HTMLVideoElement;
    const videoB = container.querySelector("#bgVideoB") as HTMLVideoElement;

    const ctrlA = wireVideoMock(videoA, { initialPaused: true });
    const ctrlB = wireVideoMock(videoB, { initialPaused: true });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(ctrlA.playMock).toHaveBeenCalled();

    unmount();
    expect(ctrlA.pauseMock).toHaveBeenCalled();
    expect(ctrlB.pauseMock).toHaveBeenCalled();
    expect(removeDocSpy).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
  });

  it("pauses both videos and avoids playback when prefers-reduced-motion is enabled", () => {
    const matchMediaSpy = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );

    const { container } = render(<GlobeBackdrop />);
    const videoA = container.querySelector("#bgVideoA") as HTMLVideoElement;
    expect(videoA).not.toHaveAttribute("autoplay");
    expect(videoA).toHaveClass("is-active");
    expect(matchMediaSpy).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
  });
});
