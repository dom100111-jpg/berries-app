# Berries Chat — Sprint 1 Corrected Installation

This corrected patch installs the WhatsApp-style direct conversation experience while preserving the project's existing translator/media composer.
It does not modify Private Teacher, Transport, Marketplace, or the old services feed.

## Important before installing

Use this corrected ZIP instead of the earlier Sprint 1 ZIP.
The corrected conversation screen imports and reuses:

`src/components/ConversationHelper.tsx`

That means the existing two-part original/translated composer, target-language selector, translate controls, camera, gallery, video, documents, emoji control, voice-note recorder, preview and send flow remain in use.

## 1. Paste the files

Extract the patch ZIP. Copy these folders into the root of your existing `berries-work` project:

- `app`
- `src`
- `supabase`

Choose **Merge** for folders and **Replace** for matching files.

Do not delete or replace `src/components/ConversationHelper.tsx`; this patch connects to the copy already in your project.

## 2. Run the SQL

Open Supabase Dashboard → SQL Editor → New query.

Copy and run the complete contents of:

`supabase/migrations/20260724000100_berries_chat_sprint1_whatsapp_conversations.sql`

The SQL adds inbox metadata, unread tracking, read receipts, indexes, a safe read-receipt function, and Realtime publication support.

## 3. Restart Expo

```bash
npx expo start --clear
```

No new npm package is required.

## Media storage pipeline retained

All selected media continues through the application's established pipeline:

1. `expo-file-system/legacy` prepares a readable local URI.
2. The file is read as Base64.
3. `base64-arraybuffer` decodes the Base64 to an ArrayBuffer.
4. The ArrayBuffer is uploaded to the `chat-media` Supabase Storage bucket.
5. Storage path, public URL, MIME type, filename and attachment kind are stored in `message_attachments`.
6. The related message row is stored in `messages`.

## Translation retained and extended

- The existing `ConversationHelper` translates the draft and allows sending the original or translated message.
- Each text-message bubble now also has a `T` button.
- Tapping `T` translates that received or sent message into the language currently selected in the composer.
- Tapping `T` again hides the translation.

## What changes after installation

- The main Chat tab opens directly to a conversation list.
- Chats show profile photo/initials, name, latest message, time, unread badge, mute/pin indicators, and read ticks.
- Search and All/Unread filters work.
- One-to-one conversations show the actual other user instead of a generic “Chat” title.
- Text, photos, videos, documents, voice notes and translation remain inside the existing ConversationHelper.
- Typing status and online presence synchronize through Supabase Realtime.
- Messages are marked read when the recipient opens the conversation.
- Photos open full screen, videos play inside the chat, documents open from the message, and voice notes play in place.

Sprint 2 will add phone contacts, exact email/phone discovery, friend requests, personal QR codes, QR scanning, invitation links, blocking/reporting, and discovery privacy.
