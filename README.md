# JOBORA AI — Your Career. On Autopilot.

Developed by **ZendaForge Technologies Limited**.

JOBORA AI is a cross-platform autonomous career intelligence, job discovery, ATS CV tailoring, Gmail/Calendar workflow assistant, and interview preparation platform.

## Implemented Live Capabilities
- **Authentication & Isolation**: Google Sign-In via Firebase Auth with strict per-user Firestore security rules (`/firestore.rules`).
- **Master CV Extraction & OCR**: Upload PDF, DOCX, TXT, or scanned CV images (`/api/cv/extract`) using `mammoth` and multimodal Gemini extraction.
- **Verified Career Knowledge Repository**: Human-in-the-loop verification preventing hallucinated employment history or credentials.
- **Live Global & Visa Job Discovery**: Real-time queries to RemoteOK, Remotive, Arbeitnow, Jobicy, Greenhouse boards, and Lever boards (`/api/jobs/discover`) with URL normalization, SHA-256 deduplication, scam/risk flagging, and visa sponsorship evidence checks.
- **AI Compatibility & Tailoring**: Weighted compatibility scoring (`/api/jobs/match`), 8 ATS CV templates (`/api/cv/tailor`), cover letters & screening answers (`/api/cover-letter/generate`), and browser-generated PDF (`jsPDF`) & DOCX (`docx`) exports.
- **Gmail & Google Calendar Intelligence**: In-memory OAuth 2.0 integration (`/api/gmail/sync`, `/api/gmail/send`, `/api/calendar/events`) requiring explicit user confirmation before sending replies or creating calendar events.
- **Interview Preparation & Voice Mock Coach**: Role briefings, timed mock sessions, text + browser SpeechRecognition voice input, and STAR rubric evaluations (`/api/interview/prep`).
- **Control & Safety**: Manual / Assisted / Autopilot modes, daily caps, Emergency Stop, immutable audit logs, NDPA/GDPR full JSON export, and permanent workspace deletion.
- **Cross-Platform Ready**: Installable PWA (`/app/manifest.ts`), Capacitor config (`/capacitor.config.ts`), Tauri config (`/src-tauri/tauri.conf.json`), and Docker container setup (`/Dockerfile`, `/docker-compose.yml`).

See `/documentation/PLATFORM_PACKAGING.md` for native mobile/desktop build instructions.
