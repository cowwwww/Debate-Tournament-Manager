# Debate Tournament Management

A tournament organiser can register teams, check them in, manage matches and collect judges’ scores. Debaters can find their matches and run a round timer. The React and TypeScript client uses PocketBase services for tournament records.

## Follow a tournament

1. The organiser creates an event and configures its registration form.
2. Teams register and check in. The organiser manages the draw and opens individual matches.
3. Judges score matches. The timer supports the speaking stages of a round.

## Explore the implementation

| Area | Entry point |
| --- | --- |
| Tournament administration | [Admin dashboard](tournament-frontend/src/pages/AdminDashboard.tsx) |
| Match operations | [Match management](tournament-frontend/src/pages/ManageMatches.tsx) |
| Scoring | [Judge scoring service](tournament-frontend/src/services/judgeScoringService.ts) |
| Timing | [Round timer](tournament-frontend/src/pages/RunTimer.tsx) |

## Run the frontend

From `tournament-frontend`, run `npm ci` followed by `npm run dev`. The [service layer](tournament-frontend/src/services/) defines the PocketBase integration used by the client.
