# Berries Studio Render Worker

This worker turns saved Studio video timelines into final MP4 files. The app creates a render job through the `studio-video-render` Supabase Edge Function. That function calls this worker at `STUDIO_RENDER_WORKER_URL`, and this worker downloads the project media, runs FFmpeg, uploads the final MP4 to Supabase Storage, and marks the render job as completed.

## Required Flow

1. The app calls `supabase.functions.invoke("studio-video-render", { action: "start" })`.
2. The Edge Function creates a row in `berries_studio_render_jobs`.
3. The Edge Function sends `{ jobId }` to `POST /render` on this worker.
4. The worker renders the MP4 and uploads it to the `berries-studio-assets` bucket.
5. The worker updates `berries_studio_render_jobs` and `berries_studio_projects.rendered_url`.

## Worker Environment

Set these variables on the worker host:

```bash
SUPABASE_URL="https://your-project-ref.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
STUDIO_RENDER_WORKER_SECRET="same-long-random-secret-used-by-the-edge-function"
STUDIO_RENDER_BUCKET="berries-studio-assets"
STUDIO_RENDER_MAX_CONCURRENCY="1"
PORT="8080"
```

`SUPABASE_SERVICE_ROLE_KEY` must stay server-side only. Do not put it in the mobile app.

## Edge Function Secrets

After deploying the worker, point Supabase to it:

```bash
supabase secrets set \
  STUDIO_RENDER_WORKER_URL="https://your-render-worker.example.com" \
  STUDIO_RENDER_WORKER_SECRET="same-long-random-secret-used-by-the-worker" \
  --project-ref your-project-ref

supabase functions deploy studio-video-render --project-ref your-project-ref
```

The secret must match exactly. The Edge Function sends it as `X-Berries-Render-Secret`, and the worker rejects requests without it.

## Local Run

```bash
cd studio-render-worker
npm install
cp .env.example .env
npm start
```

The worker requires FFmpeg and FFprobe on the machine. The Docker image installs both.

Keep `STUDIO_RENDER_MAX_CONCURRENCY=1` on small servers. Increase it only after the host has enough CPU and memory for multiple FFmpeg renders.

Check health:

```bash
curl http://localhost:8080/health
```

Dispatch a job manually:

```bash
curl -X POST http://localhost:8080/render \
  -H "Content-Type: application/json" \
  -H "X-Berries-Render-Secret: $STUDIO_RENDER_WORKER_SECRET" \
  -d '{"jobId":"render-job-uuid"}'
```

## Docker

```bash
docker build -t berries-studio-render-worker .
docker run --rm -p 8080:8080 --env-file .env berries-studio-render-worker
```

Deploy this folder as the Docker app on Render, Fly.io, Railway, Cloud Run, or another container host. The public HTTPS URL becomes `STUDIO_RENDER_WORKER_URL`.

## Output

The worker currently exports:

- H.264 MP4 video.
- AAC audio.
- Burned text layers and captions.
- Timeline clip trims, speed, fit, rotation, flips, filters, transitions, extra audio tracks, voiceover tracks, audio fades, and loudness normalization.
