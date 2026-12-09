# Changelog

## M0 Site shell (2026-12-02), SPEC v3.2
- Earlier v1.0 app code and documents moved to /archive (not built, not tested).
- Astro 7 static site, React integration, MDX, Tailwind 4, TypeScript strict, earth palette.
- Site map: Home, Guidelines (overview + 14 draft step pages), 3D Studio (hub + Meeting Hall, Hotel, Perimeter Wall, Campus), Why Rammed Earth, About / Contact.
- 14 step files in /content/guidelines: title, order, status: draft, structural flag, empty sources. No technical text yet (M1).
- Mandatory labels: "Concept visual. Not a construction design." on every 3D page; the verbatim security label on the Perimeter Wall page.
- Playwright tests: every page loads on desktop and phone, labels, draft banner, no blast-proof/certified claims, no images.
- Not done: public preview URL (host not chosen), contact form endpoint, Lighthouse run.

## M1 Guidelines framework (2026-12-02)
- Source registry in /content/sources (6 documents) with read_status: not_obtained | not_read | partly_read | read. Steps may cite only partly_read or read sources (tested).
- 14 step files cite NMAC 14.7.4 sections that were read in full (14.7.4.1 to 14.7.4.16 part C), each with a note in our own words. Each step also lists known gaps. Maintenance and repair has no citation and shows "Source needed".
- Picture metadata: /content/images/<step>.yaml, 31 picture slots (all status: needed, shown as "Photo coming from pilot build"). Schema: a published picture requires file, alt, credit, licence, checked_by and checked_on; type is always required; ai_generated can only be false.
- Verification gate (spec 5.4) in the build: status reviewed needs two different reviewers, engineer sign-off, at least one source and no open gaps.
- New page /guidelines/sources/. Step template per spec 5.1 with placeholder sections.
- `pnpm audit:content` prints what is still open.
- Tests: 152 Playwright tests pass. Build-failure checks done by hand: reviewed with no reviewers, unknown source, published picture without metadata.
- Not done: Peru E.080 not read (site unreachable from build environment); paid sources not obtained; no step text beyond purpose lines; no real pictures.

## M1 follow-up: sources read (2026-12-02)
- NMAC 14.7.4.16 to .22 read in full (Cornell LII copy; confirm against the official State Records text). Added citations for lintels (.18), bond beams (.17, .16 H/I), weather barriers (.19) and plaster (.20). Maintenance and repair is not covered anywhere in NMAC.
- Peru E.080 read from the gazette text reproduced as Annex 3.1 of a Ministry of Culture / Centro Tierra guide: index, articles 4 to 6, 8 (part), 12 to 16, annexes 1 to 5. Added E.080 citations to 13 steps. Official ministry copy still to be located.
- E.080 and NMAC differ on lift/layer height, formwork removal and curing times, soil tests and moisture checks. Flagged in each step's gaps: both values must be shown with their source (spec 5.2).
- E.080 covers reinforced earth in a seismic country: its values must sit beside NMAC, never replace it.

## M1 content pass (2026-12-03)
- Owner decisions: (1) pictures and videos removed from the site for now, with no placeholders; (2) step text written in detail.
  Media files and records archived in /archive/media-2026-12-02 (restore notes inside). Their schema rules stay in src/lib/schemas.ts with tests.
- All 14 steps written: overview, tools and materials, numbered instructions, checks, common mistakes. 525 statements. Every statement carries a citation label (NMAC 14.7.4 or Peru E.080) that links to the source list; the build fails if one does not.
- Where NMAC and E.080 give different values, both are shown side by side (7 comparisons): storeys, wall thickness, soil strength, moisture method, foundation size, layer depth, form removal and curing.
- Metric approximations are given next to US units from NMAC ("about"). Conversions are ours, not the sources'.
- Sources read: NMAC 14.7.4.7 to .20 in full (Cornell LII reprint, via a paraphrase), E.080 articles 1 to 8, 11 to 16, 21 and annexes 1 to 5.
- Honest gaps stay visible on each page ("Still to find"): 9 statements flagged "To check", 79 open gaps in total. Maintenance and repair has no source for a method and says so.
- Steps remain draft: none has been checked by two reviewers and an engineer (spec 5.4).

## M2 3D viewer and meeting hall (2026-12-03), SPEC v3.2
- Viewer: Astro island, react-three-fiber, three.js (client-only, split from the rest of the site, about 256 KB gzipped).
  Orbit, pan, zoom with touch; presets Aerial, Entrance approach, Interior, Night (Courtyard is shown as unavailable: the hall has none);
  8 numbered hotspots; sun slider with real shadows for Mogadishu (2.04 N), shown as local solar time; cutaway wall section with 5 layers;
  full screen; "Save a PNG".
- Shared material `rammed_earth_exterior`: procedural PBR set (colour, normal, roughness) from `content/materials/rammed-earth-palette.json`
  (labelled illustrative). Level lift bands of 0.15 m, tonal variation per band, speckle, small stones, formwork joint lines, soft corners,
  light weathering at the base and under the eaves. Textures are 512 px for the first frame and 1024 px after.
- Procedural draft of the hall, all sizes from `content/models/meeting-hall.json` (illustrative): 30 m by 18 m inside, pilasters, plinth,
  clerestory openings, timber bond beam, light timber gable ends, trusses, roof with deep eaves, glazed entrance with canopy, foyer,
  toilets, stage with service corridor, 300 seats.
- Every hotspot and cutaway layer note carries sources (NMAC, E.080); the build fails if one does not, or cites an unread source.
  The wall-height note says the 5 m walls are higher than NMAC Table 1's 144 inches, and is flagged "to check".
- New source record `mogadishu-position` (partly read: coordinates seen in a search result, page not opened).
- Tests added: sun position against standard solar geometry, data-file rules, palette is warm earth (never white or grey),
  rendered-pixel colour checks at 08:00, 12:00 and 16:30, hotspots, presets, sun slider, cutaway, PNG download, load time.
- Load time: about 3.9 to 4.2 s to first rendered frame with 4G-class network (1.6 Mbit/s, 150 ms) and a 4x slower CPU, in desktop Chrome with
  software WebGL. This is an emulation, not a real phone.
- Not done: soft-shadow quality is basic; no Draco/Meshopt (the model is procedural, not a .glb); Lighthouse mobile score not yet measured;
  real phone not tested; the night view has no moon.

## M2 follow-up: performance and project location (2026-12-03)
- Project moved out of OneDrive to C:\dev\earthworks. OneDrive was syncing node_modules and dist: builds failed with "file busy" and the test suite took 42 minutes instead of 2.4. The old OneDrive folder is a stale copy and is not updated any more.
- Start card: on screens narrower than 1024 px, or with Data Saver on, the 3D view shows a "Start the 3D view" card and downloads the engine only when tapped. Wide screens on a good connection start by themselves. The wall texture is prepared in a background Web Worker while the card is showing.
- Rendering is on demand (no 60 frames a second when nothing moves). Layout space is reserved so the page does not jump.
- Lighthouse mobile performance for /studio/meeting-hall/ (page as it loads, start card showing, emulated mobile, software WebGL): 47 at first, 70 after the layout and rendering fixes, 100 with the start card (FCP 1.2 s, LCP 1.7 s, blocking time 0 ms, layout shift 0, interactive 1.7 s). The 3D engine itself, once started, still blocks the main thread for about 2 s on a 4x slower CPU. That work happens after a tap, so Lighthouse does not count it.
- Load time (page, tap on the start card, engine, first frame) on emulated 4G (1.6 Mbit/s, 150 ms) with a 4x slower CPU, desktop Chrome with software WebGL: 4.4 to 4.9 s over four runs. Under the 5 s limit, with a thin margin.
- scripts/serve-dist.mjs: a static server that compresses like a real host. The tests use it. Python's and Astro's preview servers send files uncompressed, which made load times look about 2 s worse than a real host.
- Tests: 253 pass, 10 are skipped by design (desktop-only rendering tests on the phone project).

## M2 follow-up: round hall, build animation, raised ring, tour (2026-12-03)
- The meeting hall is now round: tiered seating (about 300 seats) on three sides, the stage on the fourth, a slat ceiling that hides the roof, finishes (leather and timber seats, brass, cove light).
- Build animation (40 s, 10 stages) in the 3D view, with a stage note and sources per stage, and a WebM recording button. Pre-rendered video with captions and a written transcript on the page.
- Raised ring (walkway at the height of the top seating row) around the hall, with outside stairs and a long gentle ramp, both with a red carpet. The inside back stairs were removed, so guests enter level with the top row and never climb inside. Dimensions are in content/models/meeting-hall.json.
- Tour of the finished hall (35 s, 5 shots: aerial orbit, the stairs and ramp, up the red carpet, inside, the ceiling) in the 3D view and at the end of the video. Tour notes are design notes (no technical claim, no source, no numbers); this is checked in the schema.
- Tests: hall layout (ring, stairs, ramp, tour schema), viewer (new parts, approach stage, tour), video (cue per stage and per shot).
- The copy of the project in OneDrive is stale; work is in C:\dev\earthworks.
- Open: nothing is committed to git; M3 (hotel) is next; NMAC wording was read through paraphrase and needs checking against the official text; no step has been reviewed by two people and an engineer.

## M2 follow-up: film of the finished hall, stage steps, toilets (2026-12-03)
- The video is now: the build process (40 s), then a film of the finished hall (69 s): all the way round the outside, up the red carpet and through the door at chest height, down the aisle past the seating, the stage with its steps and ramp, the view from the stage, the slat ceiling and roof, and a wide view of the whole inside.
- Stage: the steps are part of the stage (same timber) along both side edges. A low ramp (stage lowered to a stage height of 0.6 m in the model so the slope is gentle) runs across the middle of the front. No handrails, so nothing blocks the view. The ramp slope is a concept value and has not been checked against any accessibility rule.
- Toilet block on the raised ring on the side away from the entrance, built against the outside wall: three doors (women, men, larger room). Concept only: no plumbing, drainage or sanitary count has been designed.
- Tests: stage steps, stage ramp and toilet block layout; new parts in the viewer.

## M3 start: hotel layout (2026-12-04)
- Owner decision: the hotel is two floors of rooms round a courtyard, like a Spanish hacienda (replaces the single-storey brief in SPEC 6.4). The site is seven plots of 20 m by 20 m (2800 m2), the perimeter wall is outside it, and the meeting hall stays where it is.
- Capacity study with the hall fixed: one floor holds only about 17 rooms (19 with smaller rooms) on a 70 m by 40 m site; squarer shapes did not fit that simple layout. So two floors.
- Hacienda plan: rooms on the north, south and west sides of the courtyard on both floors (19 per floor, 38 in all on the assumed 70 m by 40 m site), reception, lobby, restaurant and kitchen on the fourth side facing the hall, first-floor terrace over the lobby, pool with a stone deck, two stairs, a covered link to the hall.
- The site is assumed to be one rectangle until the real outline is known. All hotel sizes are design assumptions in content/models/hotel.json.
- Hotel page shows the plan of both floors. The 3D model is the next step.
- Tests: tests/hotel.spec.ts (pure layout, run with `pnpm exec playwright test -c playwright.unit.config.ts`) and tests/hotel-page.spec.ts.

## M3: 3D hotel (2026-12-04)
- 3D model of the two-storey hacienda hotel on the hotel page, built from the plan code: 19 rooms on each floor round a courtyard, rammed-earth arcade on the ground floor, timber balcony on the first floor, sloping tile roofs with deep eaves, courtyard with pool, stone deck, pergola, standing tables, poolside bar and trees, two switchback stairs, a lift (shaft of rammed earth rising above the lobby terrace), the lobby block with a glazed entrance and a first-floor terrace, and the covered link to the meeting hall, which stands in place at the end of the site.
- One guest room and its bathroom are furnished (bed with timber headboard on a bare rammed-earth feature wall, clay plaster, timber floor and ceiling, tadelakt wet wall, floating stone vanity, walk-in shower with a linear drain, brass fittings, plant). Camera views: Aerial, Courtyard, First-floor balcony, Entrance and link, Guest room, Bathroom, Night. Sun slider, roofs can be lifted off, fullscreen, PNG.
- All notes are design notes (no figures, no sources), checked by a schema. Lift added to the plan and to the layout tests.
- Not done: Lighthouse and 4G load-time checks for the hotel page; stair, fire-escape, structural and accessibility design; the other 36 rooms are closed boxes (only one room is furnished); the hotel is not yet in the Campus view.

## M3 follow-up: lobby, kitchen, restaurant, Hilton-style room, trees (2026-12-04)
- Lobby: front desk in polished stone with a darker top, timber slat feature wall, brass sign and pendants; waiting lounge with two sofas, a stone coffee table, armchairs, side tables, rug, lamps and plants.
- Kitchen next to the lobby (staff door from the lobby, service door to the courtyard): cold room, cooking island under an extract hood, wall ovens, sink run, prep table, shelves. Concept only, not designed by a catering consultant.
- Restaurant: the first-floor terrace over the lobby and kitchen now has a roof on timber posts and is open on the pool side and on the hall side (low timber rail only). Eight round tables with chairs, a serving counter, pendants, plants. The lift opens straight onto it.
- Rooms: one large window in each outer wall, no window on the courtyard side (door only). Tall shade trees stand outside the outer walls, set 3.5 m from them. Their placement against the security brief (SPEC 6.10: no planting against building faces where it gives cover) is flagged for the security engineer.
- Guest room re-laid out in the typical international hotel pattern: entrance hall with wardrobe and bathroom, bed with its head on the side wall, TV on a console opposite, desk and lounge chair at the window. Bathroom: soaking bath with rain shower and glass screen, wall-hung toilet, floating stone vanity, large backlit mirror, round brass shaving mirror. I do not have any hotel chain's floor plan; this is the common pattern, not a copy.
- New views: all-round (360 degree) views of the lobby, kitchen, restaurant, guest room and bathroom. The camera stands at chest height and turns on the spot, automatically or by dragging.
- Trees rebuilt: branched trunks and a canopy of many leaf cards with a leaf texture, over a dark core.
- Tests: layout of the block (lift, service, kitchen, lobby, restaurant); viewer tests for the all-round views, restaurant and kitchen.

## M3 follow-up: ten plots, garden, one tour, bathroom ventilation (2026-12-04)
- Three more plots (ten in all, about 4000 m2): the hotel keeps its size at the west end, the meeting hall stays at the east end, and the 30 m between them (plus the plaza in front of the hall) is a landscaped garden: stone promenade on the hall's axis with a slatted covered walk over it, two long reflecting pools, 12 date palms, lawns with flower beds and shrubs, six shade trees, benches, lantern posts and stone walkways. Site options in content/models/hotel.json are now 100 m by 40 m (default) and 80 m by 50 m.
- The separate camera views (aerial, courtyard, balcony, entrance and the 360 buttons) are replaced by ONE tour of the hotel with ten places in order: the site from above, the garden walkway, the lobby, the kitchen, the courtyard, the stairs and balcony, the restaurant, a guest room, its bathroom and the hotel at dusk. Each walked place follows a path from outside the door at chest height with a wide field of view, then stands still and turns right round. Play, pause, previous and next, a list of the places to jump to, a caption for each place, the sun moves smoothly from one place to the next, and the picture fades where the camera moves between floors (the lift ride). Pausing lets you look around by dragging.
- The balcony rail now has gaps where each stair arrives and where the restaurant terrace joins the galleries.
- Guest room window fixed: a plaster lining had been placed across the large window of the furnished room, so it looked like a blank panel from inside. The window now shows the sky, the ground and the shade trees; the sheer curtain no longer covers it, and glass is clearer.
- Bathroom ventilation: the bathroom has no outer wall and so no window. A fan in the ceiling draws air into a vertical shaft in the corner by the door wall; the bathroom above shares the same shaft, which ends in a small earth chimney with a cap on the roof. Make-up air comes from the bedroom (which has the large window) under the bathroom door and through a louvred grille low in the door. Shown in the model (grille in the bathroom, chimneys on the roof) and in a note. Fan and shaft sizes are not designed.
- Tests: ten plots and the garden, bathroom shaft and chimneys, rail gaps, the tour data and the tour in the viewer, the guest-room window.

## Hotel realism pass and the hall tour (2026-12-04)
- Hotel realism: every surface now has a texture drawn for it (wood grain, veined marble, woven fabric, pebbled leather, brushed steel, subway tiles, plaster, bark, a woven rug) with a bump map from the same drawing, and a soft studio reflection environment so steel, glass, stone and polished wood reflect like the real thing. Furniture is built with softly rounded edges, not hard boxes. Kitchen redone with tiled walls and floor, a cold room with lever handle and hinges, a cooking island with burners, grates, knobs, oven doors with glass and a stainless hood, wall ovens, sinks cut into the counter with gooseneck taps, a prep table, hanging pots and shelves with plates. Guest room and bathroom redone with a framed bed on legs, folded duvet, pillows, a channelled headboard, bedside tables with drawers and lamps with glowing shades, a marble desk, upholstered chairs, a television with a bezel on a console, curtains hung in folds, window casing and sill, ceiling beams, a freestanding bath with a curved filler, a vessel basin with a wall tap, framed mirrors and towels. The lobby has a marble front desk with monitors, bell and orchid, sofas with separate cushions, a marble coffee table on brass legs, and framed paintings (painted canvases drawn for the model, not photographs). Trees are rebuilt: buttress roots, forking branches, a canopy made of separate leaf clumps with their own shades of green, a leaf texture with pointed leaves and midribs, and bark and palm-trunk textures.
- Sliding doors: the lobby entrance (two panels) and the glass door from the lobby to the courtyard stay shut until the camera comes within about three metres, then slide open, and close again.
- Stairs now have railings: timber handrails on the open side of both flights and across the landing, with posts and balusters that follow the slope.
- Blinking floor: floors and overlays now use polygon offsets and the near plane is changed between walking and flying, so coplanar surfaces stop fighting. Measured with a half-millimetre camera move along the stair walk: under half a per cent of pixels change.
- Meeting hall: the pre-rendered video, its captions, its transcript and the render script were deleted, and so was the "Save the animation as a video" button. The 3D page now has one tour of seven places, like the hotel: the finished hall from outside, up the red carpet and in, down the aisle, the stage, the slat ceiling, the whole inside from above, and the hall at dusk. Each walked place follows a path at chest height and then stands still and turns right round, with play, pause, previous, next and a list of places. The build animation stays as a 3D animation only.

## M4: perimeter wall and campus (2026-12-04)
- New: content/models/campus.json, src/lib/campusLayout.ts (layout and both tours), src/components/viewer/campusGeometry.ts, and the pages /studio/perimeter-wall/ and /studio/campus/, which share one scene and one engine with the hotel page.
- The wall: continuous natural rammed earth, 4.2 m high, stone plinth, tile coping, a pier at every 6 m; a tower at each corner with an open, roofed platform; open ground 26 m wide between the wall and the buildings (an assumption for the picture, flagged for the security engineer). The wall stands outside the ten plots.
- The gate: a gatehouse with a stone-framed round arch and keystone, tall timber leaves with brass studs and straps that slide apart as you approach, brass lanterns, a stone forecourt with brass inlay, a water channel along each side and date palms in stone planters; a separate pedestrian gate with its own arched door. Inside: a chicane of three staggered earth blocks with planters, a guard post, a covered inspection bay, the drive, and a round arrival court with a fountain and palms, then a path into the garden.
- Outside: a vehicle barrier line of stone bollards and planters all round, and the car park along the south wall BEYOND that line (not against the wall): 42 bays at right angles (with a shade tree in every seventh place, six in all) and 23 parked cars shown, an aisle and the public road, with parked cars. The owner asked for parking along the wall; it is placed outside the barrier line because SPEC 6.5/6.10 call for standoff and no parking against buildings. Exact distances are for the security engineer.
- Inside the wall: 158 low shrubs against it, and 49 fruit trees set well back (mango, lime, lemon, orange, grapefruit, guava, papaya, date palm, tamarind) with fruit on them, kept clear of the gate's lines of sight. The owner asked for trees next to the wall; they are set back so none is within reach of the top and none overhangs it (SPEC 6.10).
- Tours: the campus page has one tour of seventeen places: the whole campus all the way round from above, the road and gate, through the gate to the arrival court, the garden, the hotel (lobby, kitchen, courtyard, balcony, restaurant, a room and its bathroom), the meeting hall (outside, up the carpet, seating, stage, ceiling), and dusk. The wall page has its own tour of eight places about the wall. Each walked place goes at chest height and turns right round.
- The mandatory security label is shown on both pages and on the picture itself, with the spec's wording (kept in src/lib/securityLabel.ts and checked against docs/SPEC.md). Every note is a design note; none makes a technical or security claim. No source on file covers blast or standoff, so none is cited: finding and reading one (for example for the documented use of earth-filled barriers, and standoff as the main protective measure) is OPEN before such statements can be published.
- Tests: tests/campus.spec.ts (wall, gate, chicane, barrier line, parking, trees, tours, label).



## M4 fix round (2026-12-04)
- Main gate: the two leaves now swing open inward on hinges as the visitor approaches. The walk from the gate to the arrival court is a straight line on the gate axis. The concrete chicane blocks are removed everywhere (layout, model, notes, tours, tests); barriers are mentioned in the notes only as standing where the road turns towards the hotel.
- No tree, palm or shrub stands on any path (new `gardenPlan` in hotelLayout, tested). Every tree, palm and shrub stands in a soil bed, with a stone ring for courtyard and campus fruit trees.
- Doors: every door except the guest-room door and its bathroom door now slides open on approach, including the meeting hall entrance, the kitchen doors, the lift doors and the pedestrian gate.
- Campus pages: numbers removed (markers, hotspot list, stop list, caption bar); numbers stay on the standalone 3D pages.
- Stair: added the second handrail on the wall between the flights and a guard along the top of that wall.
- Courtyard trees no longer rise out of paving.
- Both on-picture labels ("Concept visual, not a construction design" and the security label) are removed from all 3D pictures. Owner decision: they stay in the notes of each page, verbatim (SPEC 6.5 wording unchanged).
- Whole-campus tour video: a "Save the whole tour as a video" button records the tour in the visitor's browser (WebM, real time) and downloads it to their computer.

## M4 second fix round (2026-12-05)
- Car park moved inside the wall (south side, both sides of the drive), bays marked and empty; the cars are removed. Outside, only the barrier line and the public road remain.
- Paint, stone and tile toned down (lower exposure and sun, darker plaster, marble, tile and fabric), on the hall page too.
- Courtyard: pergola, bar and two standing tables removed from the walk beside the lobby door; courtyard trees moved off the lobby glass and door. Kitchen: the hanging pot rail removed.
- Walking tours follow paving: the campus garden walk goes round the fountain, up the central path and along the promenade; the hotel courtyard walk keeps to the paved strip. A test checks every walking stop stays a metre from every trunk.
- Guest room: the tour walks from the restaurant back along the gallery and down the stairs to the room instead of cutting.
- The name of the place is shown along the bottom of the picture on every 3D page and is drawn into the recorded campus video.

## M5 campus only, tour and room fixes (2026-12-09)
Owner decisions: the 3D Studio is the campus only; its page shows only the 3D; the tour spends 3 seconds at the gate; no hall ceiling; guest room and bathroom rebuilt.
- Removed the pages and 3D of the standalone hotel, meeting hall and perimeter wall (and the hall-only viewer, its tests and its wall tour). /studio/, /studio/hotel/, /studio/meeting-hall/ and /studio/perimeter-wall/ now go to /studio/campus/. The main menu's 3D Studio opens the campus.
- Campus page: the 3D and its controls (play, pause, previous and next place, the list of places, sun, roofs, full screen, PNG, video) and two plain video links. No heading text (the h1 is for screen readers only), description, labels, notes, hotspot list or captions. The place name stays along the bottom of the picture and in the video. The "Concept visual" and security labels are no longer on the campus page; their wording stays in src/lib/securityLabel.ts and docs/SPEC.md. SPEC 6.5 asks for them: the owner decided to drop them from this page, so a decision on a small footer line is still open.
- Tour: the road stop with its 14 second turn is gone. A new "Through the main gate" stop walks straight through the gate in 3 seconds (a few metres outside to just inside), with no turn at the gate. The drive to the arrival court is a little quicker (2.4 m/s). The hall tour has no ceiling stop, and inside the hall the camera looks slightly down.
- Kitchen: the potted tree that stood in front of the staff door from the lobby is removed.
- Guest room and bathroom rebuilt from one plan (src/lib/roomPlan.ts) that the model and a test (tests/room.spec.ts) both use. Furniture keeps 30 cm from the window wall and curtains, 4 cm or more from each other, and the doors and walkways stay clear; the tour walks 25 cm or more from every piece. Desk and chair at the window, bed with its headboard and two nightstands, bench, television console, wardrobe, rug.
- Both doors of the room are real sliding doors now (the camera used to pass through closed leaves).
- Bathroom: a freestanding tub on four feet with a floor-standing filler and a rain shower over it with a thermostatic valve whose levers point into the room, a glass screen braced to the wall, a wall-hung toilet with its panel and flush plate, a vanity with a vessel basin, a wall-mounted spout that points down into the basin, a towel ladder and a paper holder. The mirror is a live reflection of the bathroom (three.js Reflector, drawn only when the camera is within 9 m), with a brass frame and a light strip each side.
- `window.__hotel.cam(position, look, fov)` and scripts/_stills.mjs: still pictures from any position or from any place on the tour. scripts/_layout.mjs prints the layout numbers.
- Tests: 80 pure tests pass (tests/room.spec.ts is new).

## M5 follow-up: the tour video re-recorded (2026-12-09)
- The 3D page plays public/media/earthworks-campus-tour-hd.mp4. That file was from 2026-12-05 and showed none of the M5 changes. It is replaced by a new recording (6 min 54 s, 132 MB, 1280 x 720) made from the current model on /studio/record/: the 3-second walk through the gate with no road stop and no turn, no hall ceiling stop, no tree in front of the kitchen door, the rebuilt guest room and bathroom (desk, bed, bench, tub with shower, vanity with a live mirror) and the hinged doors of the kitchen, the room and the bathroom.
- The old small WhatsApp video (public/media/earthworks-campus-tour.mp4, 2026-12-05) is removed from the site: it shows the old tour, nothing links to it, and a new small version has not been recorded (owner asked for the high quality video only).
- scripts/_videoframes.mjs saves still frames from the video on the 3D page at given fractions of its length, to check a recording.
