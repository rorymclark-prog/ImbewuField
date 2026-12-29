# First sketch and photo alignment

The same private-site workflow runs under a farmer account and a separate mentor account. The application uses mentor as its field support role. A mentor has no automatic access to another person's sites.

## What was checked

- In a disposable emulator each account signed in, created a place, made a first illustrative sketch and uploaded a bounded test photograph over the supported transfer connection. A fresh MCP client on the same grant found the site and photo and requested a preview with no historic chat context or creation key.
- The server looked up the exact creation receipt for that owner and site. A synthetic quarter turn on a non-square map moved the two illustrative centres, vegetable area and path together. The preview left the drawing unchanged. The accepted version retained its original sources. Repeating the save returned its original receipt.
- Read-only scope, an unknown photo, a different garden, coincident anchors, out-of-frame results, modified preview input and a second alignment after an edit were rejected. A paused grant could not use this tool.
- The full connector run passed 454 checks across 56 actions, including two restricted operator actions. In a separate fresh emulator the mentor run passed 115 checks across 15 actions. Run the same local setup with `node functions/connector-test.cjs --mentor` in the connector harness. Running both suites against a single token endpoint exceeded the SDK test request window. No production limit was changed.
- TypeScript, Functions compilation, 13 Functions tests, 34 related checks, pending release notes and whitespace passed. The full application suite runs in CI.

## Limits

Only first drawings explicitly labelled as illustrations are eligible. No parcel, later edit, plant, measured dimension or field block is replaced. Two centres define a similarity transform. Check another landmark before deciding whether the result is usable. Image agreement is not a survey.

These role checks used the actual OAuth and MCP handlers with synthetic accounts. They do not prove installation from a public directory, access to another person's account or mobile file transfer. The plugin remains private.
