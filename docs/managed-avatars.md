# Managed Avatars

Managed avatars are created by us and claimed through a private link. There is no public upload endpoint.

## Azure storage

Use the private `klingongames` storage account for the `ManagedProfiles` table. Store the image itself in the public `managed-avatars` blob container. The table is private; only the image URL is public.

Each profile uses partition key `managed` and a short managed ID as row key. Required properties:

- `ProfileJson`: a `ParticipantProfile` JSON object, normally containing the managed display name and language
- `AvatarUrl`: an HTTPS URL to the public avatar blob
- `ClaimCodeHash`: uppercase SHA-256 hash of the claim code
- `Status`: `active` or `disabled`

The image is uploaded manually by an administrator. The application never accepts avatar uploads.

## Claim link

The landing page accepts a link in this form:

```text
https://example.invalid/games/#managed=ID&claim=SECRET
```

The secret stays in the URL fragment and is sent once to `POST /api/managed/{id}/claim`. On success, the browser stores the returned profile locally and removes the fragment from the address bar.

The claim is possession-based: anyone who receives the private link can use it. A disabled table row immediately invalidates the link.
