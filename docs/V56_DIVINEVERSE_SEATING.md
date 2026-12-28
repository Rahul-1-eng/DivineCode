# V56: Walk to a seat, learn, and stand

Classrooms, cinema and other board rooms now have six distinct chairs with gold approach markers. Walk close to a marker to sit using the in-world button, C, or consent-gated "sit down" voice/text command. The avatar sits with a lower close camera and is unable to move until standing; stand returns to the collision-checked marker. The board or original silent film can be operated from the seat. Leaving a room or changing modes resets seating. Dance-room movement remains unchanged.

The environment is a virtual campus, not physical location tracking. Seating is ephemeral local gameplay and does not award judged credit, change an account or make API requests. It uses existing original geometric assets and adds no paid service or dependencies.

Validation: 133 web unit tests including reachable markers, collision-safe exits and explicit voice commands. Desktop and mobile Playwright cases exercise approaching a seat, sitting, checking movement is disabled, triggering the real classroom/cinema activity and standing. Full CI and previews are required before release.
