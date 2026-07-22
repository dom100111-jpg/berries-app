# Berries Chat Media Repair — Installation

This repair changes only the current Berries Chat conversation and call stack. It does not modify Stream, Studio, Private Teacher or Berries Services.

## Option A — Use the complete clean project

1. Extract `berries-work-chat-media-repaired.zip`.
2. Copy your existing local `.env` and `.env.local` files into the extracted project. They are deliberately excluded from the delivery ZIP.
3. Open Terminal in the extracted project:

```bash
cd ~/Desktop/berries-work-chat-media-repaired
npm install
```

## Option B — Apply the focused patch

Extract `Berries-Chat-Media-Audio-Camera-Repair.zip` and copy its contents into the root of the project, allowing it to replace matching files. Then run:

```bash
npm install
```

No new npm package is required.

## Apply the SQL migration

Link the project to the correct Supabase project, then push the pending migration:

```bash
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push
```

The migration is:

```text
supabase/migrations/20260808000100_berries_chat_media_presence_repair.sql
```

It installs authenticated presence and typing RPCs and enables their Realtime tables.

No Edge Function deployment is required for this repair.

## Clear the local Expo cache

```bash
npx expo start -c
```

## Test or distribute

The changes do not add a native dependency or native sound asset. When the currently installed TestFlight build already supports EAS Update with the same runtime, this JavaScript repair can be published through that existing update channel. Otherwise, increase the iOS build number and create a TestFlight build:

```bash
eas build --platform ios --profile production
eas submit --platform ios --latest
```

Test the repair on two real iPhones before replacing the public tester build.
