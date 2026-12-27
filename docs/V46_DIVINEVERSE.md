# DivineVerse — chapter 01 (review)

An original fictional engineering district, not a reconstruction of IIT Patna or GTA. Explore five landmarks in a lightweight opt-in Three.js 3D renderer or equivalent 2D campus map. Each building has a mentor, an original knowledge check, and a link to an existing DivineCode tool. The avatar uses bounded, frame-rate-independent movement, solid building/fountain collision, and a compass-oriented chase camera. Desktop uses WASD/arrows and E; mobile uses the on-screen arrows. Day/night and fast travel work without network calls from the game.

Game XP is device-local and account-scoped where identified, earned once per correct knowledge mission. It is not coins, ranked achievement, verified coding ability, a hiring score, or a certificate. Reload restores only known mission IDs. Actual judged evidence can be loaded separately by a signed-in non-guest user from the existing verified-auth endpoint; no evidence is stored in the game or automatically shared. No GPS or physical student tracking. No multiplayer, vehicles, account-wide game XP, or large-world streaming yet.

## Release gates
- Unit tests for collision/determinism and mission idempotency; web TypeScript/build; desktop/mobile browser fixtures for map, quiz, persistence, WebGL movement, fallback, and existing homepage directory.
- No new dependency (Three.js already in monorepo), hosting service, database migration, provider call, payment, or contest logic.
- Review before merging. Later expand with original vehicle traversal, more districts, optional session-based multiplayer with explicit consent, and real opt-in progress evidence. Never fabricate participation or attach game XP to ratings or rewards.
