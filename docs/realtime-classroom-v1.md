# Real-time classroom communication (v1)

Kakshya's Django teaching session remains responsible for slides, whiteboards, annotations, and Class Memory. LiveKit is used **only** for microphone audio and a teacher's screen stream. Camera publishing is **not supported**.

## Setup (no Docker required locally)

1. Create a LiveKit Cloud project (or use a deployed LiveKit SFU with TURN support). Copy its WebSocket URL, API key and API secret.
2. Set **backend server** environment variables. On Windows Command Prompt:

   ```bat
   set KAKSHYA_DATABASE_BACKEND=sqlite
   set LIVEKIT_URL=wss://your-project.livekit.cloud
   set LIVEKIT_API_KEY=your-key
   set LIVEKIT_API_SECRET=your-secret
   python manage.py migrate
   python manage.py runserver 127.0.0.1:8000
   ```

   Run those commands inside `backend/` with the virtual environment activated. Environment variables set through `set` only last for that terminal session. Never commit secrets.

3. In another terminal from the repository root, run `npm ci` and `npm run dev`.
4. Sign in as a teacher, start an **Online** or **Hybrid** teaching session, test the microphone permission, then open the live desk. The real room joins automatically; click **Share screen** and choose a tab/window/screen.
5. Sign in as an enrolled student using a **different browser profile** (or second device) and join the live class. The student hears the teacher and sees the shared screen. Students are initially listen-only. Raise a hand; the teacher can allow/revoke audio from the live panel. The student must press **Speak** to enable their microphone.

For remote devices a local Django/Vite setup on localhost is not enough: deploy the frontend over HTTPS and make the Django API reachable on the same origin or through a secure reverse proxy. Browsers require secure contexts for microphone/screen capture. Use a headset or echo-canceling classroom speakerphone in hybrid mode.

## API and security

- `GET /api/teaching/media/status/`: authenticated readiness flag (no secrets).
- `POST /api/teaching-sessions/<session-id>/media-token/`: short-lived, room-bound token for an enrolled member of an active online/hybrid class.
- `GET /api/teaching-sessions/<session-id>/communication/`: participant presence + last 100 saved comments/questions (poll every 3s).
- `POST /api/teaching-sessions/<session-id>/communication/`: post comment/question, raise/lower hand; teachers may mark questions answered or grant/revoke a student mic.

Teacher token grants only microphone and screen_share tracks. Student tokens are subscribe-only until granted microphone publishing. Neither role can publish camera tracks. Media signing keys never leave Django; user IDs are used instead of email addresses in provider identity.

**Not included in this version:** recording, transcription, camera, media files in Class Memory, server push via WebSockets, notification fan-out, advanced room moderation, billing/cost controls. Live discussion persists in Django, but the participant list is a soft-presence indicator with a 25-second timeout, not a guaranteed provider attendance audit. Media infrastructure errors are shown in the live panel; the existing teaching stage still functions independently.

## Acceptance checklist

- Confirm the media status reports `available: true` with backend credentials.
- Teacher can speak/mute and student hears teacher across **separate browser profiles**.
- Teacher screen share appears within the student's live stage; stopping screen share restores the native stage.
- Student can't publish mic/camera/screen without a teacher grant; after grant, student can speak and teacher hears it. Revocation stops publishing.
- Comment/question appears on the other device and remains after refresh.
- Hand raise/permission/answered-state update across users.
- Students outside the classroom and ended/suspended classes cannot receive media tokens.
- Test disconnect/reconnect and browser playback policies (use **Enable remote audio** when prompted).

LiveKit room transport uses WebRTC. You do not run audio through Django or store audio/video in Class Memory.
