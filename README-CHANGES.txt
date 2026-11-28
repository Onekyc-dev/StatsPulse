STATSPULSE HOMEPAGE PERFORMANCE PATCH

Changed files:
- app/page.tsx
- lib/db.ts
- components/LeaguesHub.tsx

What changed:
1. Homepage match loading now requests only the date window shown by the homepage date strip (3 days back, 10 days ahead).
2. Homepage-only match loads use a lightweight context: they fetch fixtures and the involved teams, and skip loading each league's full historical fixture archive, absences, predictions, lineups and provider prediction payloads. Full match detail pages and other loadMatches callers keep the existing full context.
3. League previews are fetched only when a country is expanded, and only for leagues in that country. Changing the selected date refreshes the currently expanded country's previews.
4. Homepage league loading is batched in groups of 10 instead of launching all 49 league loads simultaneously.

Upload the three files to the matching paths in the StatsPulse repository, replacing the existing files. Do not upload the README-CHANGES.txt file into the app folders; it is only an explanation.

Important verification:
A full Next.js production build has not been run in this environment because the project dependencies are not installed here. After committing these changes, check the Vercel build result before testing the live homepage.
