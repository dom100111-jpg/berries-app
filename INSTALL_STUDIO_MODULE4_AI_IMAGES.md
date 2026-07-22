# Berries Studio — Module 4 Installation

This patch installs **Studio Module 4 only** on top of the clean Module 3 project.

Module 4 adds real server-backed image AI tools to photo projects:

- Remove Background with transparent PNG output
- AI Remove for prompt-based object/person removal
- Background replacement
- AI Expand / outpainting into square, portrait or landscape frames
- AI avatar creation from the selected photo
- Photo restyling presets
- Natural AI retouching
- Text-to-image generation
- Replace the selected image or insert the result as a separate movable layer

Private Teacher and existing Chat conversation/call/feed files are unchanged.

## 1. Copy the patch files

Extract the Module 4 patch ZIP into the root of the existing Module 3 project.

Choose **Merge** for folders and **Replace** only for the two matching files:

```text
src/BerriesChat/StudioPhotoEditorScreen.tsx
supabase/config.toml
```

The rest of the Module 4 source, function and migration files are new.

## 2. Packages

Module 4 adds no npm package. It uses the packages already installed by the existing Studio:

- `expo-image-manipulator`
- `expo-file-system`
- `@supabase/supabase-js`
- `lucide-react-native`

Restore the existing project dependencies when needed:

```bash
npm ci --legacy-peer-deps
```

Do not install an unofficial OpenAI package in the Expo app. The API key and image requests remain inside the Supabase Edge Function.

## 3. Apply the SQL migration

From the project root, run:

```bash
npx supabase@latest db push
```

This applies:

```text
supabase/migrations/20260802000100_berries_studio_module4_ai_images.sql
```

The migration creates `public.berries_studio_ai_image_jobs`, owner-only row-level security policies, indexes and the required image MIME types for the existing `berries-studio-assets` bucket.

You may alternatively paste that migration into **Supabase Dashboard → SQL Editor** and run it once.

## 4. Configure the OpenAI secret

Module 3 already required `OPENAI_API_KEY`. If it is already configured, do not create another key.

To set or replace it:

```bash
npx supabase@latest secrets set OPENAI_API_KEY="YOUR_OPENAI_API_KEY"
```

Optional model overrides:

```bash
npx supabase@latest secrets set \
  OPENAI_STUDIO_IMAGE_MODEL="gpt-image-1" \
  OPENAI_STUDIO_TRANSPARENT_MODEL="gpt-image-1"
```

`OPENAI_STUDIO_TRANSPARENT_MODEL` is kept separate because background removal requires transparent image output.

Never place the OpenAI API key in Expo source code, `app.json`, public environment variables or the ZIP sent for future modules.

## 5. Deploy the function

Confirm the project is linked:

```bash
npx supabase@latest link --project-ref YOUR_PROJECT_REF
```

Deploy Module 4:

```bash
npx supabase@latest functions deploy studio-image-ai
```

For detailed deployment output:

```bash
npx supabase@latest functions deploy studio-image-ai --debug
```

After deployment, confirm this function appears under **Supabase Dashboard → Edge Functions**:

```text
studio-image-ai
```

## 6. Start or rebuild the app

Clear Metro after copying the patch:

```bash
npx expo start --clear
```

Module 4 adds no new native package or permission. A new native build is not required only because of Module 4, but a new TestFlight/App Store build is required to distribute the updated JavaScript bundle in a normal production build:

```bash
eas build --platform ios
```

## 7. Test Module 4

Open **Chat → Studio → an image project**, then select **AI Edit**.

Verify:

1. Remove BG produces a transparent PNG and keeps the foreground subject.
2. AI Remove removes the described unwanted object and reconstructs the area.
3. New BG preserves the foreground subject while replacing the background.
4. AI Expand produces the selected square, portrait or landscape output frame.
5. AI Avatar uses the selected image as its reference.
6. Restyle applies the selected visual style.
7. AI Retouch keeps the person's identity and overall composition.
8. Generate creates a new image from a text prompt.
9. Replace selected updates the selected image layer.
10. New layer adds an independent movable layer.
11. Undo/redo works after applying an AI result.
12. Close and reopen the project; the generated layer and storage path persist.
13. Export and Stream posting include the AI-generated result.
14. Existing Module 1 photo tools, Module 2 video timeline and Module 3 audio/captions still open normally.
15. Private Teacher and ordinary Chat conversations remain unchanged.

## Security and processing notes

- The Edge Function requires an authenticated user.
- It verifies that the Studio project belongs to the signed-in user.
- Selected photos are normalized to PNG and uploaded under that user's Studio project before processing.
- The function rejects source paths outside the signed-in user's Studio folder.
- Generated results are stored in the existing public `berries-studio-assets` bucket under the user's project folder.
- AI image requests can consume OpenAI API credits and may take longer than ordinary local photo edits.
