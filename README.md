# Debate Tournament Manager

A tournament workspace for organisers and judges. Teams register for events, organisers schedule rounds and assign judges, and judges record ballots in a match room. The chair interface coordinates timers and audio cues during a debate.

## Inside the platform

| Workflow | Implementation |
| --- | --- |
| Event setup and registration | [Tournament setup](tournament-frontend/src/pages/CreateTournament.tsx) and [registration](tournament-frontend/src/pages/RegisterTournament.tsx) |
| Draw and judging | [Bracket board](tournament-frontend/src/components/BracketBoard.tsx) and [judge workspace](tournament-frontend/src/components/JudgeWorkspace.tsx) |
| Live rounds | [Match room](tournament-frontend/src/pages/MatchRoomPage.tsx) and [chair controls](tournament-frontend/src/pages/AIChair.tsx) |
| Persistence and validation | [PocketBase hooks](pocketbase/pb_hooks/) and [backend tests](tournament-backend/tests/) |

## Development

Install the frontend dependencies with `npm ci --prefix tournament-frontend`. Run `npm run dev` from the repository root to start Vite, or `npm run build` to create the production bundle. The React client uses a configured PocketBase instance. The [database scripts](scripts/) and [schema migrations](pocketbase/pb_migrations/) document the server setup. Runtime data and local environment values are supplied separately.
