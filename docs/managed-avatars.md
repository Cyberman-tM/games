# Managed Avatars

A managed avatar has a fixed name and picture. Administrators create it on the
[admin page](admin.md#managed-avatare) and pass it on through a private link. Players cannot
upload anything themselves.

## Storage

The table `ManagedProfiles` is in the storage account configured in `AzureWebJobsStorage`. Each
avatar has the partition key `managed`, its ID as row key and these properties:

- `ProfileJson`: a `ParticipantProfile` JSON object with the managed display name and language
- `AvatarUrl`: the HTTPS URL of the picture
- `ClaimCodeHash`: uppercase SHA-256 hash of the claim code
- `Status`: `active` or `disabled`
- `AddedBy`, `AddedAt`: who created the avatar, and when

The pictures are in the blob container `avatars`, see [Bilder in Azure](admin.md#bilder-in-azure).
Browsers load them directly from there.

## Claim link

The landing page accepts a link in this form:

```text
https://example.invalid/games/#managed=ID&claim=SECRET
```

The landing page reads the code from the URL fragment and sends it in the
body of `POST /api/managed/{id}/claim`. On success, it saves and selects the avatar,
sets its language, enables **Remember profile data in this browser** and removes the
fragment from the address bar.

The browser keeps all claimed avatars in local storage under `klingon-managed-avatars`,
separate from the profile. They appear by name in the avatar selection, so players can switch
between them and their own avatar. With a managed avatar selected, the form shows and locks its
name. The player's own name and avatar settings come back with the next own avatar. The saved
profile always contains the player's own data and refers to a selected managed avatar by
`managedId`. **Remove from this browser** deletes an avatar there. The link brings it back.

The returned avatar contains a `proof`, which the browser sends when entering a room. The API
checks it and does not store it with the participant. The room state leaves it out as well, so
that others in the room cannot copy the avatar.

Anyone who has the link can claim the profile, as often as they like, until the avatar is
blocked or gets a new link.

## Blocking and changing

- When entering a room, the API checks the row again. A blocked or deleted avatar gets
  `409 managed_avatar_disabled`, even if it was claimed before. Whoever is already in a room stays
  there until they leave.
- After a new name or picture, everyone who has already claimed the avatar keeps the old version
  until they open the link again. The old pictures are kept for that and are deleted with the avatar.
- The name is reserved. Without the avatar, nobody can enter a room with it.
