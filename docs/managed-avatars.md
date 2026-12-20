# Managed Avatars

Managed avatars are created by us and claimed through a private link. There is no public upload endpoint.

## Azure storage

The API reads the private `ManagedProfiles` table from the storage account
configured in `AzureWebJobsStorage`. Store the image in the public
`managed-avatars` blob container. The API accepts an absolute HTTPS image
URL. Browsers load the image directly from that URL.

Each profile uses partition key `managed` and a managed ID as row key. Set these properties when provisioning a profile.

- `ProfileJson`: a `ParticipantProfile` JSON object, normally containing the managed display name and language
- `AvatarUrl`: an HTTPS URL to the public avatar blob
- `ClaimCodeHash`: uppercase SHA-256 hash of the claim code
- `Status`: set `active` for newly issued links. The API rejects claims when the value is `disabled`.

The image is uploaded manually by an administrator. The application never accepts avatar uploads.

## Claim link

The landing page accepts a link in this form:

```text
https://example.invalid/games/#managed=ID&claim=SECRET
```

The landing page reads the code from the URL fragment and sends it in the
body of `POST /api/managed/{id}/claim`. On success, it imports the returned
profile, enables **Remember profile data in this browser**, saves the profile
in local storage and removes the fragment from the address bar. With the
imported avatar selected, the form locks the managed display name.

Anyone who has the link can claim the profile while the row is enabled.
Setting the row to `disabled` blocks subsequent claims. The current Azure
room-entry check validates the imported avatar without rechecking the
row status, so previously imported profiles can still join.

The local test server returns `404 managed_claim_invalid` for the claim
endpoint. Claiming a profile currently requires the Azure API.
