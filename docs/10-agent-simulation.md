# 10-agent multiplayer simulation

The simulator starts ten independent Socket.IO clients in a private room. It runs three rounds by default and writes a JSON report into \`test-results/\`.

## What the agents exercise

- Room creation, joining, ten-player capacity and match start.
- Server role assignment and game-state broadcasts.
- Movement updates across a varied set of map coordinates.
- Crew task completion and sabotage repair attempts.
- Impostor sabotage, vent use and elimination attempts.
- Body reports, emergency meetings, votes and meeting chat.
- Invalid task, sabotage, vent and body identifiers (the server should reject them).

This is a server-protocol simulation. It does not render the 3D scene and cannot certify visual quality, camera clipping, mobile FPS, or client-side collision behavior.

## Run locally

Start the game server in one terminal:

\`\`\`sh
npm run server
\`\`\`

In a second terminal:

\`\`\`sh
npm run test:agents
\`\`\`

To target a remote test server:

\`\`\`sh
GAME_URL=https://your-test-server.example npm run test:agents
\`\`\`

Configuration:
- \`GAME_URL\` (or \`SERVER_URL\`): server URL; defaults to \`http://127.0.0.1:3000\`.
- \`ROUNDS\`: number of sequential rounds; defaults to \`3\`.
- \`DURATION_MS\`: duration of each round; defaults to \`25000\`.

The simulator writes a timestamped JSON report to \`test-results/\`.

## GitHub Actions

The **Multiplayer 10-agent simulation** workflow runs on pushes that change server code, the simulator, or package manifests. It also supports manual execution from the Actions tab. The JSON report is uploaded as the \`space-mystery-10-agent-report\` artifact.
