import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Mic,
  ShieldCheck,
  Wifi,
} from "lucide-react";
import {
  useOnline,
  useTeachingDay,
  useWorkspaceHref,
} from "../../app/workspace";
import {
  Badge,
  Banner,
  Button,
  EmptyState,
  LoadingPage,
  NotFound,
  PageHeader,
  QueryError,
} from "../../components/ui";
import { ResourceList } from "../../components/domain/ResourceList";
import { useDeviceCheck } from "./useDeviceCheck";

export default function PreflightPage() {
  const { classId } = useParams();
  const { data, isPending, isError, refetch } = useTeachingDay();
  const online = useOnline();
  const href = useWorkspaceHref();
  const navigate = useNavigate();
  const mic = useDeviceCheck("audio");
  const camera = useDeviceCheck("video");
  const video = useRef<HTMLVideoElement>(null);
  const [demoProviderEnabled, setDemoProviderEnabled] = useState(false);
  useEffect(() => {
    if (video.current) {
      video.current.srcObject = camera.stream;
      if (camera.stream) void video.current.play().catch(() => undefined);
    }
  }, [camera.stream]);
  useEffect(() => {
    if (!isPending) document.querySelector<HTMLElement>("main h1")?.focus();
  }, [isPending]);
  if (isPending)
    return (
      <main>
        <LoadingPage />
      </main>
    );
  if (isError || !data)
    return (
      <main>
        <QueryError
          retry={() => {
            void refetch();
          }}
        />
      </main>
    );
  const c = data.classes.find((item) => item.id === classId);
  if (!c)
    return (
      <main>
        <NotFound home={href("/teacher/today")} />
      </main>
    );
  const ready = data.providerReady || demoProviderEnabled;
  const resources = data.resources.filter((r) => r.classId === c.id);
  return (
    <main className="preflight-page">
      <div className="preflight-header">
        <Link className="text-link" to={href("/teacher/today")}>
          <ArrowLeft size={17} /> Back to workspace
        </Link>
        <Badge tone="info">DEMO · NO BROADCAST</Badge>
      </div>
      <div className="preflight-container">
        <PageHeader eyebrow={c.name} title="Ready to teach?" />
        <p className="preflight-intro">
          Check your devices and prepared material before entering the
          classroom.
        </p>
        {!online && (
          <Banner tone="attention">
            You’re offline. Reconnect before entering the demo classroom. Your
            class and teaching position are retained.
          </Banner>
        )}
        <div className="preflight-grid">
          <section className="panel">
            <div className="camera-preview">
              {camera.stream ? (
                <video
                  ref={video}
                  autoPlay
                  playsInline
                  muted
                  aria-label="Your camera preview"
                />
              ) : (
                <>
                  <Camera size={32} aria-hidden="true" />
                  <strong>Camera is off</strong>
                  <span>Your video stays private during this check.</span>
                </>
              )}
            </div>
            <div className="device-controls">
              <div className="device-row">
                <div>
                  <h2>
                    <Mic size={18} aria-hidden="true" /> Microphone
                  </h2>
                  <p role="status">
                    {mic.state === "ready"
                      ? "Microphone access confirmed · Not broadcast"
                      : mic.state === "checking"
                        ? "Waiting for microphone permission…"
                        : "Optional for this demo"}
                  </p>
                </div>
                <Button
                  onClick={() =>
                    mic.state === "ready" || mic.state === "checking"
                      ? mic.stop()
                      : void mic.check()
                  }
                >
                  {mic.state === "checking"
                    ? "Cancel microphone check"
                    : mic.state === "ready"
                      ? "Stop microphone test"
                      : mic.state === "error"
                        ? "Retry microphone"
                        : "Test microphone"}
                </Button>
              </div>
              {mic.error && <Banner tone="attention">{mic.error}</Banner>}
              {mic.devices.length > 0 && (
                <label className="form-field">
                  Microphone device
                  <select
                    value={mic.deviceId}
                    onChange={(e) => mic.select(e.target.value)}
                  >
                    <option value="">System default</option>
                    {mic.devices.map((device, index) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {device.label || `Microphone ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="device-row">
                <div>
                  <h2>
                    <Camera size={18} aria-hidden="true" /> Camera
                  </h2>
                  <p role="status">
                    {camera.state === "ready"
                      ? "Camera preview ready · Not broadcast"
                      : camera.state === "checking"
                        ? "Waiting for camera permission…"
                        : "Optional for this demo"}
                  </p>
                </div>
                <Button
                  onClick={() =>
                    camera.state === "ready" || camera.state === "checking"
                      ? camera.stop()
                      : void camera.check()
                  }
                >
                  {camera.state === "checking"
                    ? "Cancel camera check"
                    : camera.state === "ready"
                      ? "Stop camera test"
                      : camera.state === "error"
                        ? "Retry camera"
                        : "Test camera"}
                </Button>
              </div>
              {camera.error && <Banner tone="attention">{camera.error}</Banner>}
              {camera.devices.length > 0 && (
                <label className="form-field">
                  Camera device
                  <select
                    value={camera.deviceId}
                    onChange={(e) => camera.select(e.target.value)}
                  >
                    <option value="">System default</option>
                    {camera.devices.map((device, index) => (
                      <option key={device.deviceId} value={device.deviceId}>
                        {device.label || `Camera ${index + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className="device-privacy">
                <ShieldCheck size={16} aria-hidden="true" />
                Tests stop when you leave this page. No audio or video is sent
                to a server.
              </p>
            </div>
          </section>
          <div className="preflight-support">
            <section className="panel">
              <div className="panel-header">
                <h2>Connection check</h2>
              </div>
              <div className="panel-body">
                <div className="check-row">
                  <Wifi size={19} aria-hidden="true" />
                  <span>
                    <strong>
                      {online ? "Browser reports online" : "Browser is offline"}
                    </strong>
                    <small>
                      Bandwidth and provider reachability are not measured in
                      this demo.
                    </small>
                  </span>
                </div>
                <div className="check-row">
                  <CheckCircle2 size={19} aria-hidden="true" />
                  <span>
                    <strong>
                      {ready
                        ? "Demo provider available"
                        : "Live provider not connected"}
                    </strong>
                    <small>
                      {ready
                        ? "Local teaching interface only. No meeting or participants."
                        : "A production provider requires account connection."}
                    </small>
                  </span>
                </div>
                {!ready && (
                  <Button onClick={() => setDemoProviderEnabled(true)}>
                    Use demo provider
                  </Button>
                )}
              </div>
            </section>
            <section className="panel">
              <div className="panel-header">
                <h2>Today’s Desk</h2>
                <Badge>{resources.length} resources</Badge>
              </div>
              {resources.length ? (
                <ResourceList resources={resources} />
              ) : (
                <EmptyState title="An empty teaching desk">
                  You can still explore the demo classroom without a resource.
                </EmptyState>
              )}
            </section>
          </div>
        </div>
        <div className="preflight-footer">
          <p>
            Entering opens a demo classroom. Devices turn off; nobody is
            notified or connected.
          </p>
          <Button
            variant="primary"
            disabled={
              !online ||
              !ready ||
              mic.state === "checking" ||
              camera.state === "checking"
            }
            onClick={() => {
              mic.stop();
              camera.stop();
              navigate(href(`/live/${c.id}/session/demo`));
            }}
          >
            Enter demo classroom <ArrowRight size={17} />
          </Button>
        </div>
      </div>
    </main>
  );
}
