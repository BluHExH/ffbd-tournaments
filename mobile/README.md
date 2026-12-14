# BANGLAR TOURNAMENTS — Android App

Expo / React Native Android app for the BANGLAR TOURNAMENTS platform.

## Requirements
- Node.js LTS and npm
- Expo CLI / EAS CLI
- An Android device for final runtime testing

## Install dependencies
```bash
cd mobile
npm install
```

## Local development
Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` using the Supabase project URL and publishable/anon key. Never place a Supabase service-role key in the client app.

```bash
npx expo start
```

## Android APK
The `preview` EAS profile is configured for an installable internal-distribution APK:

```bash
npx eas-cli build --platform android --profile preview
```

The EAS project ID and Android package are configured in `app.json`. EAS account authentication and Android signing credentials must be available to the account that starts the cloud build.

## Implemented app areas
- Supabase authentication with session persistence and login-required routing
- Home, tournaments, results, wallet, profile and player sections
- Tournament registration and My Matches
- Room ID/password reveal and copy
- Wallet buckets, transaction history and referral rewards
- Invite Friends, referral code and share flow
- Player Career and results
- Profile photo selection/upload
- Bengali/English language support
- Push notification registration and in-app notifications

## Security notes
- The Admin Panel remains website-only.
- The mobile app does not expose admin CRUD.
- Guests are redirected to authentication before entering the main app.
- Only public Supabase client credentials belong in the app; privileged operations must remain server-side.
