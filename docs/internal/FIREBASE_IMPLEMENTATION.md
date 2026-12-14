# Firebase implementation notes (internal)

Developer notes on how Firebase is used. The public description is in [../ARCHITECTURE.md](../ARCHITECTURE.md).

## Files

| File | Role |
| --- | --- |
| `lib/firebase.ts` | Initialises app, Auth, Firestore, Storage from `NEXT_PUBLIC_FIREBASE_*`. Exports `isFirebaseConfigured`. Optional emulator hookup |
| `lib/auth.ts` | `signUp`, `signIn`, `signInWithGoogle`, `resetPassword`, `logOut`, `getUserProfile`, `updateUserProfile` (restricted to editable fields) |
| `lib/auth-context.tsx` | `AuthProvider` and `useAuth()` exposing `user`, `userProfile`, `loading`, `refreshProfile` |
| `lib/firestore.ts` | All reads and writes for templates, projects, drafts, usage, suggestions |
| `lib/types.ts` | Document types |
| `firestore.rules` | Security rules, the real authorization layer |
| `firestore.indexes.json` | Composite and collection group indexes |

## Behaviours worth remembering

- A template use is a batch: create `userProjects/{id}`, create `templates/{tid}/usage/{uid}_{projectId}`, and bump `usageCount` by 1 with `lastUsageProjectId`. The rules require all three together, so a project counts at most once.
- Creators cannot change `usageCount` or `creatorId`. Non-creators can only bump `usageCount` and `lastUsageProjectId`.
- Templates store `creatorName` because profiles are private.
- Templates must be unpublished before deletion.
- Revenue share is capped at 70 percent in the UI, in `publishTemplate`, and in the rules. Keep the three in sync.
- Suggestions: the creator can only change `status` and `resolvedAt`. Applying a patch happens client side through `updateTemplate` before the status update.
- Firestore rejects `undefined` values, so data is cleaned before writes (see `lib/positions.ts`).
