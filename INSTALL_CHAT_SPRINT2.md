# Berries Chat Sprint 2 — Installation

This patch adds WhatsApp-style contact discovery on top of the installed Chat Sprint 1.
It does **not** replace `ConversationHelper.tsx`, the translator controls, message bubbles,
or the existing ArrayBuffer/Base64 + `expo-file-system/legacy` media upload flow.
Private Teacher is untouched.

## 1. Copy the patch

Copy these folders/files from the patch into the root of your existing `berries-work` project:

- `app/`
- `src/`
- `supabase/`
- `app.json`
- `package.json`
- `package-lock.json`

Choose **Merge** for folders and **Replace** for matching files.

## 2. Install the two Expo packages

From the main `berries-work` folder, run:

```bash
npm install --legacy-peer-deps
```

The patch adds the SDK 54-compatible packages:

- `expo-contacts ~15.0.11`
- `expo-camera ~17.0.10`

You can also verify them with:

```bash
npx expo install expo-contacts expo-camera
```

## 3. Run the Sprint 2 SQL

Open Supabase Dashboard → SQL Editor and run the entire file:

```text
supabase/migrations/20260725000100_berries_chat_sprint2_contact_discovery.sql
```

Run it **after** the Chat Sprint 1 SQL:

```text
20260724000100_berries_chat_sprint1_whatsapp_conversations.sql
20260725000100_berries_chat_sprint2_contact_discovery.sql
```

The migration is idempotent, so running the complete Sprint 2 file again is safe if a previous attempt was rolled back.

## 4. Create a new native build

Sprint 2 adds native Contacts and Camera modules plus new permission text. An old TestFlight or
development binary cannot use the new native configuration. Create a new build:

```bash
npx eas-cli@latest build --platform ios --profile production
```

For local native testing, use:

```bash
npx expo run:ios
```

Expo Go can test basic Contacts/Camera behavior, but your final application build must be rebuilt.

## 5. Clear Metro

```bash
npx expo start --clear
```

## What Sprint 2 adds

- The Chat `+` button now opens the real contact hub.
- Phone contact permission and registered-contact matching.
- Raw address-book email addresses and phone numbers are **not uploaded**; the app sends SHA-256 hashes for matching.
- Exact email search only—partial email searches do not list people.
- Exact phone search only—partial phone searches do not list people.
- Incoming and outgoing contact requests.
- Accept and decline controls.
- Personal Berries QR code and shareable `berries://chat-contact` link.
- In-app QR scanner.
- Deep-link contact invitation screen.
- Discovery privacy controls for email, phone, address-book matching, and QR.
- Safe get-or-create direct conversation RPC after contact approval.

## Existing Chat Sprint 1 behavior preserved

- `src/components/ConversationHelper.tsx`
- Original/translated message composer
- Translate button on messages
- Photos, videos, documents and voice notes
- `expo-file-system/legacy`
- Base64 → `base64-arraybuffer` → ArrayBuffer uploads
- Existing `chat-media` storage bucket and attachment records
