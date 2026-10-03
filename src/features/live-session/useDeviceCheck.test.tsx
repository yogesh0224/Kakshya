import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDeviceCheck } from "./useDeviceCheck";

describe("device permission lifecycle", () => {
  it("releases a capture that resolves after leaving preflight", async () => {
    let resolve!: (stream: MediaStream) => void;
    const stop = vi.fn();
    const stream = {
      getTracks: () => [{ stop, addEventListener: vi.fn() }],
    } as unknown as MediaStream;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(
          () =>
            new Promise<MediaStream>((r) => {
              resolve = r;
            }),
        ),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });
    const { result, unmount } = renderHook(() => useDeviceCheck("video"));
    let request!: Promise<void>;
    act(() => {
      request = result.current.check();
    });
    unmount();
    resolve(stream);
    await request;
    expect(stop).toHaveBeenCalledOnce();
  });
  it("explains permission denial and supports a successful retry and stop", async () => {
    const stop = vi.fn();
    const stream = {
      getTracks: () => [{ stop, addEventListener: vi.fn() }],
    } as unknown as MediaStream;
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("Denied", "NotAllowedError"))
      .mockResolvedValueOnce(stream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia, enumerateDevices: vi.fn().mockResolvedValue([]) },
    });
    const { result } = renderHook(() => useDeviceCheck("audio"));
    await act(() => result.current.check());
    expect(result.current.error).toContain("browser’s site settings");
    await act(() => result.current.check());
    await waitFor(() => expect(result.current.state).toBe("ready"));
    act(() => result.current.stop());
    expect(stop).toHaveBeenCalledOnce();
    expect(result.current.state).toBe("idle");
  });
});
