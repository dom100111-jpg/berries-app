# Change Report

## Why the ringing continued

The call audio loop was started asynchronously. If the call was answered while the sound file was still loading, the cleanup function could run before the sound object existed. The sound object then finished loading afterward and continued looping. On the caller side, ringback also depended too heavily on one realtime database update.

## Fixes

- Added cancellation tokens around ringtone and ringback creation.
- Added a server-backed ringing acknowledgement from the receiving device.
- Caller ringback begins only after the receiving device acknowledges that it is actually ringing.
- Added a 1.2-second call-state fallback refresh while a call is active.
- Ringback stops on accepted database state or remote participant connection.
- `Connected` appears briefly, then changes to `In call`.
- Chat realtime channels now use unique names per screen instance.
- Realtime setup failure is logged instead of showing the user a blocking popup.
- Call exit uses the existing navigation stack where possible, avoiding duplicate Chat screens.
