#!/usr/bin/env bash
# Web build pointed at the local stack. server.mjs serves dist/ at http://localhost:54321.
set -euo pipefail
cd "$(dirname "$0")/../.."
EXPO_PUBLIC_SUPABASE_URL=http://localhost:54321 EXPO_PUBLIC_SUPABASE_ANON_KEY=local npx expo export --platform web --clear
