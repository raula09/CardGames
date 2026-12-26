# AGENTS.md

## Project Overview
A real-time multiplayer card game platform supporting traditional rulesets (**Bura**, **Georgian Joker**, **Texas Hold'em Poker**, and future games), wagering/betting, single-player/mixed lobbies with **multi-difficulty AI bots**, and **co-op / team modes** (e.g., 2v2 Bura, team-based variants).

## Tech Stack
- **Frontend (`apps/web`)**: JavaScript (ES2023+), React 19, Vite, Tailwind CSS, Zustand (live table/WebSocket state), TanStack Query (REST/lobby/profile), Motion (card animations), `@microsoft/signalr`, Vitest + Playwright.
- **Backend (`src/`)**: C# / .NET 10 (LTS), ASP.NET Core Web API, SignalR (real-time gameplay), Entity Framework Core, xUnit + FluentAssertions.
- **Data & Infrastructure**:
  - **PostgreSQL**: Source of truth for users, double-entry betting/chip ledgers, match history, and ELO/rankings.
  - **Redis**: Active table state snapshots, turn timers, matchmaking queues, and SignalR scale-out backplane.
  - **Docker Compose**: Local PostgreSQL and Redis instances.

## Repository Layout
```text
/
├── apps/web/                     # React + JS frontend (Vite)
│   ├── src/features/lobby/       # Matchmaking, table creation, betting stakes
│   ├── src/features/table/       # Shared card table UI, seats, animations, chat
│   ├── src/features/games/       # Game-specific table overlays (bura/, joker/, poker/)
│   └── src/services/signalr/     # SignalR connection & event handlers
├── src/
│   ├── CardArena.Api/            # ASP.NET Core REST controllers + SignalR Hubs
│   ├── CardArena.Core/           # Shared domain models (Card, Deck, Seat, Team, IGameEngine)
│   ├── CardArena.Engines/        # Isolated, pure game rule engines
│   │   ├── Bura/                 # 1v1, 3-player, and 2v2 co-op traditional Bura
│   │   ├── Joker/                # Traditional Georgian Joker (classic & 9-card)
│   │   └── Poker/                # No-Limit Texas Hold'em (side pots, blinds, showdowns)
│   ├── CardArena.Bots/           # Difficulty-tiered bot strategies (Easy, Medium, Hard)
│   ├── CardArena.Ledger/         # Betting escrow, atomic payouts, wallet transactions
│   └── CardArena.Infrastructure/ # EF Core (PostgreSQL), Redis state store
├── tests/
│   ├── CardArena.Engines.Tests/  # Deterministic rule & edge-case tests
│   ├── CardArena.Bots.Tests/     # Bot legality & strategy tests
│   └── CardArena.Ledger.Tests/   # Concurrency & financial integrity tests
└── docker-compose.yml
Setup & Verification Commands

Run these commands to verify changes before finishing any task:

    Start local dependencies (Postgres + Redis):
    docker compose up -d

    Backend build & test:
    dotnet build
    dotnet test

    Run a single game engine test suite:
    dotnet test tests/CardArena.Engines.Tests --filter "FullyQualifiedName~Bura"

    Database migrations:
    dotnet ef database update --project src/CardArena.Infrastructure --startup-project src/CardArena.Api

    Frontend install, dev, lint, test:
    pnpm --dir apps/web install
    pnpm --dir apps/web dev
    pnpm --dir apps/web lint
    pnpm --dir apps/web test

Core Architecture & Non-Negotiable Rules
1. Server-Authoritative Gameplay & Information Hiding

    All game state transitions, turn validation, shuffling, and scoring must run exclusively in CardArena.Engines on the backend.

    Never leak hidden state: Before broadcasting via SignalR, project the full GameState into a per-player PlayerGameView that strips opponent hands, undealt deck order, and hidden cards.

    Cryptographic RNG only: All deck shuffles must use System.Security.Cryptography.RandomNumberGenerator (Fisher-Yates). Never use System.Random for dealing or shuffling.

2. Pluggable Game Engines & Traditional Rules

    Every game implements IGameEngine<TState, TAction> as a deterministic, pure state machine (no DB calls, no SignalR calls, no DateTime.Now inside engines—pass clocks/RNG via interfaces for deterministic testing).

    Preserve traditional rules strictly in each engine's dedicated module:

        Bura: 36-card deck, 3-card hands, trump suit, 31 points to win a hand, valid combinations (Bura, Molodka, 4-of-a-kind/3-of-a-kind), and Davi/Se stake doubling. Support 1v1 and 2v2 Co-op (partners seated across, shared team tricks/points, no card peeking).

        Joker (Georgian): 36-card deck with 2 Jokers, round structure (1-to-8, 9s, 8-to-1), dealer call restriction (total bids cannot equal cards dealt), Joker lead/follow declarations (High/Take vs. Low/Under), Khishti penalties, and Premia (bonus) calculation.

        Poker (Texas Hold'em): 52-card deck, blinds/antes, proper side-pot splitting for multi-way all-ins, exact hand ranking and kicker tie-breaking.

    Adding a new game must not require modifying existing game engines.

3. Co-op & Team Modes

    Seats are indexed 0..N-1 clockwise. In 2v2 games, teams are assigned by parity (SeatIndex % 2) so partners sit opposite each other.

    Team-based scoring, shared trick piles, and team payouts must be handled inside the game's IGameEngine and CardArena.Ledger (splitting pots/winnings evenly across winning teammates).

4. AI Bots & Difficulty Tiers

    Every game engine must expose an IBotStrategy implementation supporting BotDifficulty.Easy, BotDifficulty.Medium, and BotDifficulty.Hard:

        Easy: Legal moves with lightweight heuristics and occasional suboptimal plays.

        Medium: Sound rule-based heuristics (trump management, pot odds, safe bidding).

        Hard: Card counting (tracking played cards only), partner-aware co-op signaling/play, and Monte Carlo / determinized simulation within a strict time budget (max 300ms per move).

    No cheating bots: Bots must receive the exact same PlayerGameView as a human player. Never pass the full GameState or deck to a bot.

    Simulate natural pacing on the server (e.g., 500–1200ms delay) before broadcasting a bot's move so UI animations remain readable.

5. Betting, Wallets & Financial Integrity

    Always use C# decimal for balances, bets, pots, and rake. Never use float or double.

    All currency movements must use a double-entry ledger in PostgreSQL inside a serializable or row-locked database transaction.

    Escrow flow: Lock/escrow buy-ins or bets before a hand/match starts; settle atomically on completion; refund automatically if a table aborts before play begins.

    Every bet/payout endpoint and hub action must enforce idempotency keys to prevent double-charging on retries or reconnects.

6. Real-Time Communication & Disconnect Handling

    Keep SignalR Hubs (CardArena.Api/Hubs/) thin: validate auth/table membership, delegate to application services, and broadcast projected views.

    Persist active table state in Redis after every valid state transition.

    Handle player disconnects with a configurable grace period (e.g., 30–60s). On timeout, either auto-fold/auto-pass or substitute a bot according to table rules—never deadlock a table.

Coding Conventions
Backend (.NET / C#)

    Use file-scoped namespaces, primary constructors where clean, record types for immutable events/actions/DTOs, and async/await with CancellationToken propagation.

    Validate all incoming REST/SignalR payloads with FluentValidation or DataAnnotations.

    Never swallow exceptions in hubs or background turn-timer services; log structured events with TableId, GameType, and UserId.

Frontend (JavaScript + React)

    Pure JavaScript (.js / .jsx)—do not introduce TypeScript files unless explicitly requested. Use JSDoc annotations for complex state shapes and SignalR payloads.

    Keep game-rule validation out of React components. The server sends legalActions in PlayerGameView; the UI highlights and enables only those actions.

    Separate SignalR state (Zustand stores in src/features/table/store/) from REST server state (TanStack Query).

    Keep card rendering and table layouts responsive across desktop and mobile viewports.

Testing & Definition of Done

    Engine changes: Must include unit tests covering both normal play and tricky rule edge cases (e.g., Bura 31-point exact stop & Davi doubling, Joker dealer bid restriction & Khishti, Poker split side pots).

    Bot changes: Must include automated simulation tests proving bots never return an illegal action across 100+ randomized hands per difficulty.

    Ledger changes: Must include tests verifying zero-sum pot distribution and concurrent bet safety.

    Before considering a task complete, run dotnet test, pnpm --dir apps/web lint, and pnpm --dir apps/web test, and fix any failures.

Security Boundaries

    Never commit secrets, JWT signing keys, or database/Redis credentials. Use dotnet user-secrets locally and environment variables in deployment.

    Do not modify EF Core migration history files manually; generate new migrations via dotnet ef.