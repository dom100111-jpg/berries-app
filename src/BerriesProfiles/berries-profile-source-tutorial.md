# Berries / Paris Profile Source Rules

Use this to stop avatar confusion.

## Correct profile sources

### 1. Normal comments / replies / DMs
Read from:

```txt
berries_public_profiles_view
```

This is the real Paris user profile.

Use it for:

```txt
comment avatar
comment name
reply avatar
reply name
DM user avatar
normal profile preview
```

### 2. Service provider badge
Read from:

```txt
berries_service_providers
```

Use it only to check:

```txt
is this person registered as a service provider?
which service?
which city?
reward stars?
admin opportunity?
```

### 3. Ride driver documents
Read from:

```txt
transport_provider_profiles
transport_driver_verifications
```

Use it only for Ride driver/provider registration and verification.

Do not use `transport_provider_profiles` for normal comment avatars.
