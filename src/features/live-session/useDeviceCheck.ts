import { useEffect, useRef, useState } from "react";

type DeviceState = "idle" | "checking" | "ready" | "error";
export function deviceErrorMessage(error: unknown, kind: "audio" | "video") {
  const name =
    error && typeof error === "object" && "name" in error ? error.name : "";
  const device = kind === "audio" ? "microphone" : "camera";
  if (name === "NotAllowedError" || name === "SecurityError")
    return `Permission to use your ${device} was blocked. Allow access in your browser’s site settings, then retry.`;
  if (name === "NotFoundError")
    return `No ${device} was found. Connect a device and retry, or continue without it.`;
  if (name === "NotReadableError")
    return `Your ${device} may be in use by another app. Close that app and retry.`;
  if (name === "OverconstrainedError")
    return `The selected ${device} is unavailable. Choose another device and retry.`;
  return `Your ${device} couldn’t be checked. You can retry or continue without it.`;
}
export function useDeviceCheck(kind: "audio" | "video") {
  const [state, setState] = useState<DeviceState>("idle");
  const [error, setError] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const active = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  function release() {
    active.current?.getTracks().forEach((track) => track.stop());
    active.current = null;
  }
  useEffect(
    () => () => {
      generation.current += 1;
      release();
    },
    [],
  );
  function stop() {
    generation.current += 1;
    release();
    setStream(null);
    setState("idle");
    setError("");
  }
  async function check(selectedId = deviceId) {
    const request = ++generation.current;
    release();
    setStream(null);
    setState("checking");
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("error");
      setError(
        "Device checks need a supported browser on HTTPS or localhost. You can continue without devices.",
      );
      return;
    }
    try {
      const constraint = selectedId
        ? { deviceId: { exact: selectedId } }
        : true;
      const next = await navigator.mediaDevices.getUserMedia({
        audio: kind === "audio" ? constraint : false,
        video: kind === "video" ? constraint : false,
      });
      // A permission prompt can outlive the route. Never keep late-resolving capture alive.
      if (request !== generation.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      active.current = next;
      setStream(next);
      setState("ready");
      next.getTracks().forEach((track) =>
        track.addEventListener(
          "ended",
          () => {
            if (request === generation.current) {
              release();
              setStream(null);
              setState("error");
              setError(
                "Device access ended. Check browser permissions and retry.",
              );
            }
          },
          { once: true },
        ),
      );
      const all = await navigator.mediaDevices.enumerateDevices();
      if (request === generation.current)
        setDevices(
          all.filter(
            (device) =>
              device.kind === (kind === "audio" ? "audioinput" : "videoinput"),
          ),
        );
    } catch (failure) {
      if (request === generation.current) {
        release();
        setStream(null);
        setState("error");
        setError(deviceErrorMessage(failure, kind));
      }
    }
  }
  function select(id: string) {
    setDeviceId(id);
    if (state === "ready") void check(id);
  }
  return { state, error, stream, devices, deviceId, check, stop, select };
}
