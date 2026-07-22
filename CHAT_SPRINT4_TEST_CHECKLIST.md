# Berries Chat Sprint 4 — Test Checklist

Use two different Berries accounts where possible.

## Installation

- [ ] Paste all patch files into the project root using Merge/Replace.
- [ ] Run `20260727000100_berries_chat_sprint4_stream.sql` successfully.
- [ ] Confirm the `berries-stream-media` bucket exists in Supabase Storage.
- [ ] Restart Metro with `npx expo start --clear`.

## Entry and feed

- [ ] Open Chat and confirm the new black Stream button appears.
- [ ] Open Stream and confirm the For You feed fills the screen vertically.
- [ ] Swipe upward and downward between posts.
- [ ] Switch between For You and Following.
- [ ] Confirm only the visible video plays.
- [ ] Tap a video to pause/resume it.
- [ ] Toggle video sound.
- [ ] Swipe horizontally through a post containing multiple media items.

## Create a post

- [ ] Choose one photo from Gallery and publish it.
- [ ] Choose one video from Gallery and publish it.
- [ ] Create a post with multiple photos/videos, up to 10 items.
- [ ] Record a photo with Camera and publish it.
- [ ] Record a short video with Camera and publish it.
- [ ] Confirm upload progress is displayed.
- [ ] Confirm the post opens in Stream after publishing.
- [ ] Test Everyone visibility.
- [ ] Test Followers visibility using a second account.
- [ ] Turn comments off and verify the comment composer is disabled.

## Social actions

- [ ] Like and unlike a post; confirm the counter changes.
- [ ] Save and unsave a post.
- [ ] Add a comment from another account.
- [ ] Delete your own comment by long-pressing it.
- [ ] Share a post using the native share sheet.
- [ ] Follow and unfollow a creator.
- [ ] Confirm followed creators appear in the Following feed.

## Profiles

- [ ] Tap a creator avatar or name.
- [ ] Confirm name, bio, follower/following/post counts, and post grid load.
- [ ] Tap a grid item and confirm Stream opens at that post.
- [ ] Open your own profile and create a new post from it.

## Safety and moderation

- [ ] Select Not interested and confirm the post disappears.
- [ ] Report a post and confirm it is hidden.
- [ ] Block a creator and confirm all of their posts disappear.
- [ ] Delete one of your own posts and confirm it disappears.

## Regression

- [ ] Chat list still opens normally.
- [ ] Text translation and ConversationHelper still work.
- [ ] Photos, videos, documents, and voice notes still send in Chat.
- [ ] Audio/video calls still work.
- [ ] Contacts, email/phone search, and QR discovery still work.
- [ ] Private Teacher remains unchanged.
