# Where we stopped (2026-12-03, end of day)

## Done and working
- M0 shell, M1 guidelines (text only, no pictures), M2 viewer + round meeting hall.
- Raised ring with outside stairs and ramp (red carpet), toilet block on the far side, stage with side steps (timber) and a low central ramp (stage height 0.6 m), no handrails on the stage.
- Build animation (40 s) and a 69 s film of the finished hall: all round outside, up the carpet and through the door at chest height, down the aisle, the stage, from the stage, the ceiling, the wide interior view.
- New video rendered: public/videos/meeting-hall-build.webm (+ .vtt captions with a cue per stage and per film shot). Render takes about 3 hours on this laptop with software WebGL; do not re-render unless the model or tour changes.

## Test status (last full run: 338 passed, 11 failed, 11 skipped)
Fixed since that run (not yet re-run in full): stage-order test now includes "approach"; the "no videos" test allows the one generated video on the Meeting Hall page. After those two fixes, hall, site and video specs were re-run and the video specs passed.
Still to re-run with `--workers=1` (they failed only under heavy load, probably timing, not confirmed):
- viewer.spec: orbit, zoom, camera presets (entrance preset stopped 2.51 instead of < 2.5), "Save the animation as a video" (timeout), "parts appear in the order of building" on phone, "playing the tour starts it" (context setup timeout).
Command: `pnpm exec playwright test --workers=1 tests/viewer.spec.ts -g "orbit|zoom|camera presets|Save the animation|tour of the finished|parts appear"`
If orbit/zoom/presets still fail on their own, suspect the camera-restore effect or `controls.enabled` in Viewer.tsx (added with the tour).

## Still open
- Nothing reviewed by two people and an engineer; NMAC wording read through paraphrase, check against official text.
- Stage ramp slope and toilet block are concept only (no accessibility or plumbing design).
- M3 (hotel) is next in the spec.
- The OneDrive copy of the project is stale; work only in C:\dev\earthworks.
- To view: `pnpm build`, then `node scripts/serve-dist.mjs 4321`, open http://localhost:4321/studio/meeting-hall/ in Edge.


## Update 2026-12-04
- The meeting hall video was deleted on the owner's request. The hall page has a 3D tour (7 places) like the hotel's; see docs/CHANGELOG.md.
- Hotel: ten plots, garden, one tour of ten places, realism pass, sliding doors, stair railings. Quick tests: `pnpm exec playwright test -c playwright.unit.config.ts` (pure layout and tour data for the hotel and the hall).
- Heavy browser tests render with software WebGL and are slow (the hotel is heavy): run them one file at a time with `--workers=1`.


## Update 2026-12-09
- The site is the campus only: /studio/campus/ shows the 3D and its controls and nothing else. The old hotel, meeting hall and perimeter wall pages are gone (they redirect to the campus). See docs/CHANGELOG.md, section M5.
- Guest room and bathroom are built from src/lib/roomPlan.ts; tests/room.spec.ts checks the plan. Pure tests: `pnpm exec playwright test -c playwright.unit.config.ts` (80 pass).
- Still pictures for checking the model from anywhere: build, serve with `node scripts/serve-dist.mjs 4321`, then `node scripts/_stills.mjs <outdir> room:0.5:turn "cam=name,x,y,z,tx,ty,tz,fov"`.
- The tour videos in public/media are recorded with scripts/_recordvideo.mjs (about 10 minutes each on a real GPU). Record again whenever the tour or the model changes.
