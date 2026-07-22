# Berries Chat Sprint 1 Corrected Test Checklist

## Existing ConversationHelper

- [ ] The conversation bottom area matches the existing Berries ConversationHelper.
- [ ] Original and translated message boxes both appear.
- [ ] Translator can be turned on/off.
- [ ] A target language can be selected.
- [ ] Original text can be sent.
- [ ] Translated text can be sent.
- [ ] Each text-message bubble shows a functional `T` translate button.
- [ ] Tapping `T` displays the translation; tapping again hides it.

## Inbox

- [ ] Touch the main Chat tab and confirm it opens the chat list, not “Coming Soon.”
- [ ] Existing direct conversations appear.
- [ ] Profile picture or initials appear for each conversation.
- [ ] Last message and time are correct.
- [ ] Search finds a conversation by name or message text.
- [ ] All and Unread filters work.
- [ ] A new incoming message creates/increments an unread badge.
- [ ] Pull-to-refresh works.

## Conversation

- [ ] Opening a chat shows the other user’s name and avatar.
- [ ] Text messages send and appear on both devices in realtime.
- [ ] “typing…” appears on the other device while composing.
- [ ] “online” appears while the other user has the same conversation open.
- [ ] Sent messages show one/two ticks and blue read ticks after the recipient opens the chat.
- [ ] Date dividers appear correctly.

## Media and storage

- [ ] Camera photo sends.
- [ ] Gallery photo sends and opens full screen.
- [ ] Video sends and plays inside the conversation.
- [ ] Document sends and opens.
- [ ] Voice note records, previews, deletes, sends and plays.
- [ ] A sent media message creates a row in `messages`.
- [ ] Its metadata creates a row in `message_attachments`.
- [ ] Its file exists in Supabase Storage bucket `chat-media`.

## Regression

- [ ] Private Teacher still opens and works.
- [ ] Ride and other services are unchanged.
- [ ] The app starts without a missing-module or TypeScript bundling error.
