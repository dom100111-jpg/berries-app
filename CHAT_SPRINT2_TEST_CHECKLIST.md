# Berries Chat Sprint 2 — Test Checklist

Use two real Berries accounts on two devices whenever possible.

## Database

- [ ] Sprint 1 SQL succeeds.
- [ ] Sprint 2 SQL succeeds with no error.
- [ ] `berries_chat_discovery_profiles` exists.
- [ ] `berries_chat_contacts` exists.
- [ ] `berries_chat_contact_requests` exists.
- [ ] `berries_chat_blocks` exists.

## Navigation

- [ ] Open the main Chat tab.
- [ ] Tap the new-chat button.
- [ ] The screen opens as **New chat**, not the old placeholder.
- [ ] Existing Sprint 1 conversations still open normally.
- [ ] Translator and media sending inside conversations still work.

## Exact discovery

- [ ] Enter only part of a name: no public user list appears.
- [ ] Enter a partial email: no random accounts appear.
- [ ] Enter the complete email of Account B: Account B appears.
- [ ] Enter the complete phone number of Account B: Account B appears.
- [ ] Search never reveals Account B's raw email or phone number in the result card.

## Contact requests

- [ ] Account A sends Account B a request.
- [ ] Account A sees **Pending**.
- [ ] Account B sees an incoming request in realtime.
- [ ] Account B can decline it.
- [ ] Send it again and accept it.
- [ ] Both accounts appear in each other's Contacts section.
- [ ] Tapping the contact opens one direct conversation.
- [ ] Reopening the contact returns to the same direct conversation instead of making duplicates.

## Phone contacts

- [ ] Tap **Phone contacts**.
- [ ] The system permission prompt explains why Berries needs Contacts access.
- [ ] Denying permission does not crash the app.
- [ ] Granting permission scans the address book.
- [ ] Only registered/discoverable Berries contacts appear.
- [ ] Local contact names can be shown beside the Berries profile.
- [ ] Raw address-book details are not inserted into Supabase discovery tables.

## QR

- [ ] Tap **My QR** and confirm a QR code appears.
- [ ] Share the contact link.
- [ ] Account B taps **Scan QR** and grants camera permission.
- [ ] Scanning Account A's QR resolves Account A.
- [ ] Account B can send a contact request.
- [ ] Opening `berries://chat-contact?token=...` opens the Berries contact invitation screen.
- [ ] A random/non-Berries QR shows a clear error and allows scanning again.

## Privacy

- [ ] Open the Settings icon on New chat.
- [ ] Disable exact email search and save.
- [ ] Another account can no longer find this account by email.
- [ ] Disable exact phone search and verify phone search stops working.
- [ ] Disable phone contact matching and verify address-book matching stops working.
- [ ] Disable QR invitations and verify the QR can no longer be resolved.
- [ ] Re-enable the settings for normal use.

## Native build

- [ ] `npm install --legacy-peer-deps` completes.
- [ ] A new iOS development/TestFlight build is created after adding Contacts/Camera.
- [ ] iOS Contacts permission appears.
- [ ] iOS Camera permission appears.
- [ ] Android READ_CONTACTS and CAMERA permissions appear when Android is tested.
