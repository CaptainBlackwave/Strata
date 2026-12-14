# Google Play policy answers for Strata

Issue: strata-tno. Plan step A6 in `google-play-plan.md`. ADR-0002 §6.

These are the answers for the policy forms in the Play Console (App content), written to match the privacy policy at
https://strata.pbbgvault.com/privacy word for word in substance. If one changes, change the other in the same pull
request. They describe the game as it is live today: Google sign-in and the shop are off. Before either ships,
update the privacy policy, the Data safety form and the content rating together.

Google changes these forms often. Items marked *(check)* are our reading of the form as of 2026-12-13, so check the
wording in the Console before submitting.

## Privacy policy

- URL: `https://strata.pbbgvault.com/privacy`

## App access

- All functionality is available without special access. Sign-in is optional, so reviewers need no test account.

## Ads

- The app contains no ads.

## Content rating (IARC questionnaire)

- Category: Game.
- Violence, fear, sexuality, crude humour, bad language, controlled substances: none.
- Gambling or simulated gambling: no. Coins are earned in play and can't be bought or cashed out.
- Users can interact or exchange content with each other: no. There is no chat, and profile names are only seen on
  the player's own device.
- Shares the user's current location: no.
- Digital purchases: no, until the shop ships. Change this answer, and resubmit, with the shop release.

## Target audience and content

- Target age groups: 13 to 15, 16 to 17, and 18 and over. Not under 13 (ADR-0002 §6).
- "Could the store listing unintentionally appeal to children?" *(check)* The art is a calm seaside style, not
  aimed at young children, so we answer no. Google may still ask for changes if a reviewer disagrees.

## Data safety

| Question | Answer |
|---|---|
| Does the app collect or share any of the required user data types? | Yes, when a player makes an account |
| Is all of the user data collected by the app encrypted in transit? | Yes (HTTPS only) |
| Do you provide a way for users to request that their data is deleted? | Yes: in the app, and at the deletion URL below |
| Is data shared with third parties? | No. Our host and Cloudflare are service providers acting for us, which Play does not count as sharing *(check)* |

Data types collected. Every one is optional (players choose to make an account), is not shared, and is not processed
ephemerally:

| Data type in the form | What it is in Strata | Purposes |
|---|---|---|
| Personal info: Email address | The account's email | Account management, App functionality (password reset and deletion emails) |
| Personal info: User IDs | The username | Account management |
| App activity: Other actions *(check)* | The cloud save: progress, settings and the profile name | App functionality (carry progress to another device) |
| Device or other IDs *(check)* | IP address and browser details of the last sign-in and each signed-in session | Account management; Fraud prevention, security and compliance |

Not collected: name, address, phone number, location, contacts, photos, files, health, financial info, messages,
web browsing, installed apps, ad identifiers, crash logs or diagnostics.

When the shop ships, add Financial info: Purchase history (order ids and purchase tokens, for App functionality).
When Google sign-in ships, the email row covers the Google account's email; add nothing else unless Pulse keeps
more from Google than the email and Google id.

## Account deletion

- Deletion URL: `https://strata.pbbgvault.com/delete-account/`
- In the app: Settings, then Account, then Delete account.
- What is deleted: the account (username, email, password hash), the cloud save, sessions and sign-in records, all
  at once. Server backups drop it within 30 days. Nothing is kept after deletion.
- Partial deletion without deleting the account: not offered.

## Other declarations

- News app, government app, financial features, health features, COVID-19 tracing: no.
