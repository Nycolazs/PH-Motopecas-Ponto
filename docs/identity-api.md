# Identity API

This product can be the single source of identity for other systems of the same company. Name, login, password and situation (active or inactive) are changed here only; each connected system keeps its own profiles and permissions.

The API is server-to-server. It never serves browsers, desktop apps or people.

## Connecting a system

1. An administrator opens **Empresa & Sistema › Sistemas conectados** and clicks **Conectar sistema**.
2. The key is shown once. Only its SHA-256 is stored; a lost key cannot be recovered.
3. Configure the key and the public API address on the **server** of the other system. By convention: `PONTO_API_URL` and `PONTO_API_KEY`.

Use one key per system. To replace a key, disconnect the system and connect it again with the same name: people are linked by their id, so nobody has to be imported again. There is no overlap between the two keys, so change the other system right after.

## Authentication

Send the key in every request:

```http
X-Identity-Key: ponto_…
```

A missing, unknown or revoked key answers `401 IDENTITY_KEY_INVALID`. The key opens only the two routes below; bearer tokens of people are not accepted here. Never put the key in a browser, an app, a URL or a log.

## GET /identity/users

Returns everyone, inactive people included. Nobody is ever removed from the list.

```json
{
  "generatedAt": "2026-12-31T12:00:00.000Z",
  "users": [
    {
      "id": "8f876ef4-dff4-4d58-91bc-e964d75c03da",
      "name": "João da Silva",
      "login": "joao",
      "role": "EMPLOYEE",
      "active": true,
      "credentialVersion": 3
    }
  ]
}
```

| Field               | Meaning                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                | Permanent UUID. Link local users by it, never by login or name: both can change.                                                                             |
| `role`              | `ADMIN` or `EMPLOYEE` **here**. It must not grant anything in the other system.                                                                              |
| `active`            | The person may sign in here (account active **and** access enabled).                                                                                         |
| `credentialVersion` | Changes whenever the password changes. Compare for _different_, never for greater. The rare automatic rehash of a password (security policy) changes it too. |

## POST /identity/verify

Checks a password. It does not open a session here.

```json
{ "userId": "8f876ef4-dff4-4d58-91bc-e964d75c03da", "password": "…" }
```

Always `200` when the key and the body are valid:

```json
{
  "valid": true,
  "user": {
    "id": "…",
    "name": "…",
    "login": "…",
    "role": "EMPLOYEE",
    "active": true,
    "credentialVersion": 3
  }
}
```

```json
{ "valid": false, "reason": "INVALID_CREDENTIALS" }
```

```json
{ "valid": false, "reason": "INACTIVE" }
```

- `INACTIVE` is returned only when the password is right. An unknown `userId` answers `INVALID_CREDENTIALS`, in the same time as a wrong password.
- A password changed or an account deactivated while the check was running is never answered as valid.
- `password` accepts 1 to 256 characters, like the sign-in of this product. Outside that range the answer is `400`, so treat such a password as wrong before calling.
- Attempts are audited here with the name of the system and never with the password. There is no attempt limit on this side: apply the limit of your own sign-in **before** calling.

## Errors

```json
{
  "status": 401,
  "code": "IDENTITY_KEY_INVALID",
  "message": "Chave de acesso do sistema inválida ou revogada.",
  "requestId": "…",
  "timestamp": "2026-12-31T12:00:00.000Z"
}
```

| Status | Code                   | Cause                         |
| ------ | ---------------------- | ----------------------------- |
| 400    | `VALIDATION_ERROR`     | Invalid body                  |
| 401    | `IDENTITY_KEY_INVALID` | Missing, wrong or revoked key |
| 5xx    | any                    | This product could not answer |

Anything other than `200` with the shapes above means **unavailable**, not "wrong password". New fields may be added to the responses: ignore the ones you do not know.

## What a connected system must do

- Verify the password of a linked person only through `/identity/verify`. Never keep the password, not even hashed, and never fall back to an old local password when this API is unavailable: answer `503` and let the person try again.
- Read `/identity/users` about once a minute. Update name, login and situation, and end the person's sessions when `active` becomes `false` or `credentialVersion` differs from the last one seen.
- An error, an unexpected shape or an **empty** list changes nothing. Only an explicit answer signs someone out.
- A linked person missing from the list is inactive. But when **none** of the linked people appears, the list comes from another installation (wrong address or database): treat it as an error and change nobody.
- Do not apply an answer whose request started before the last one already applied to that person.
- Refuse local changes of name, login, password and situation of linked people.

## Effect of each change made here

| Change here                                 | `active`                        | `credentialVersion` | Sessions here                    |
| ------------------------------------------- | ------------------------------- | ------------------- | -------------------------------- |
| Person changes the own password             | unchanged                       | changes             | Others end; the one in use stays |
| Administrator sets a new password           | unchanged                       | changes             | All end                          |
| Deactivation, access removed or termination | `false`                         | unchanged           | All end                          |
| Account active again                        | `true` if the access is enabled | unchanged           | None were open                   |
| Access enabled, always with a new password  | `true` if the account is active | changes             | None were open                   |
| Name                                        | unchanged                       | unchanged           | Unchanged                        |
| Login                                       | unchanged                       | unchanged           | All end                          |

Termination turns off both the account and the access, and reactivating the person brings back only the account: `active` stays `false` until an administrator enables the access with a new password.
