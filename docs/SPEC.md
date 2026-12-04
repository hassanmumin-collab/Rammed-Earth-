<!-- Extracted from EarthWorks_Studio_Specification_v3.2.docx. Table formatting was flattened in extraction; the .docx remains the original. -->
Product Specification: EarthWorks Studio
Version 3.2. Owner: Hassan Mumin. Status: approved for build. Replaces all earlier versions.
This file is the single source of truth. Any AI coding assistant working in this repository must read it in full before writing code and must follow it over its own assumptions. Where this file is silent, ask before inventing.
0. Kickoff prompt (paste at the start of each session)
You are building EarthWorks Studio, described in SPEC.md at the repository root (version 3.2). Read it fully first. It is a showcase website with two parts: (1) a step-by-step rammed earth guidelines section with accurate pictures, and (2) interactive 3D visuals of a rammed earth meeting hall, a single-storey hotel and a security perimeter wall. Build nothing else. Work only on the milestone I name. Every factual or technical statement shown on the site must carry a source from /content. Never describe the perimeter wall as blast-proof or certified. When finished, list what you built, what tests pass, and what is still open.
1. What the product is
EarthWorks Studio is a public showcase website that makes the case for rammed earth as a construction method for East Africa and the Horn of Africa. It has two parts:
Guidelines. A step-by-step visual guide to how a rammed earth wall is built. Each step has instructions, accurate pictures and sources.
3D Studio. Interactive 3D visuals that visitors can rotate and explore:
a rammed earth meeting hall
a single-storey hotel (one floor layout)
a security perimeter wall enclosing both, designed around Somalia's security context
A short Why Rammed Earth page ties the two together. Every claim on it is sourced.
The site is for investors, clients, government officials and partners. It is not a construction tool.
2. Out of scope
Do not build: login, user accounts, a plan editor, a mix calculator, a chat assistant, WhatsApp, cost or carbon calculators, approvals, translations. Code from earlier versions goes to /archive and is removed from the build.
3. Tech stack
Layer
 | Choice
 | Framework
 | Astro (static site) with React islands, TypeScript strict
 | Styling
 | Tailwind CSS
 | Content
 | Markdown/MDX files with YAML front matter in /content
 | 3D
 | three.js via @react-three/fiber and @react-three/drei; models loaded as glTF (.glb)
 | Images
 | Astro image optimisation; WebP output; every image has alt text and a credit line
 | Hosting
 | Static host (Vercel, Netlify or Cloudflare Pages)
 | Tests
 | Playwright for page loads and 3D viewer smoke tests; Lighthouse performance score of 85 or higher on mobile
 | 4. Site map
Home. Hero image or 3D scene, one-line proposition, links to Guidelines, 3D Studio and Why Rammed Earth.
Guidelines. Overview page plus one page per step.
3D Studio. One page per model (Meeting Hall, Hotel, Perimeter Wall) and a combined Campus view.
Why Rammed Earth. Sourced benefits and limitations.
About / Contact. Studio description and contact form (static form service).
Visual style: warm earth palette (ochre, terracotta, sand, charcoal), generous white space, large photography, clean sans-serif type. It should feel like an architecture studio portfolio.
5. Part 1: Guidelines
5.1 Steps
What rammed earth is
Selecting and testing soil
Preparing and mixing the material
Checking moisture
Foundations and damp-proofing
Setting up formwork
Placing and ramming lifts
Openings, lintels and fixings
Corners and wall junctions
Bond beams and roof connection
Removing formwork and curing
Weather protection and finishes
Testing and quality checks
Maintenance and repair
Each step page contains: purpose, tools and materials, numbered instructions, a picture for each key action, checks before moving on, common mistakes, and sources.
5.2 Sources
Source
 | Access
 | New Mexico Earthen Building Materials Code, 14.7.4 NMAC (2021, amended 2023)
 | Free, public
 | Peru Norma Técnica E.080 "Diseño y Construcción con Tierra Reforzada" (2017)
 | Free, public
 | Walker, Keable, Martin, Maniatidis, *Rammed earth: design and construction guidelines*, BRE EP 62 (2005)
 | Paid
 | Keable and Keable, *Rammed Earth Structures: A code of practice*, 2nd edition
 | Paid
 | NZS 4297, 4298, 4299
 | Paid
 | ASTM E2392
 | Paid
 | Rules:
Write all text in our own words. Never copy text, tables or figures from sources.
Each step cites document, edition and section.
Where sources give different values, show each value with its source. Do not pick one.
Steps involving structure end with: "Structural design must be done or checked by a licensed engineer."
Each step file has status: draft | reviewed. Draft steps show a "Draft, under technical review" banner.
5.3 Picture accuracy rules
Pictures are the most visible part of the guide, so they follow strict rules:
Instruction pictures are never AI-generated. AI images can show wrong tools, wrong lift depths and wrong formwork, and viewers cannot tell.
Allowed picture types, in order of preference:
Real photographs of the actual step, taken on a pilot wall or a real project, with photographer credit.
Technical illustrations (clean vector drawings) drawn from the cited source and checked by the engineer before publishing.
Licensed photographs from other projects, with the licence and credit recorded.
Each picture has front matter: type (photo | illustration | licensed), credit, licence, step, checked_by, checked_on.
Until real pictures exist, the site shows a neutral placeholder labelled "Photo coming from pilot build". It never shows a stand-in AI image.
AI-generated images may appear only on Home and Why Rammed Earth as mood images, labelled "Artist's impression".
5.4 Verification
A step moves to reviewed only after two people independently check every statement against its source, mismatches are resolved, and the engineer signs off.
6. Part 2: 3D Studio
6.1 Approach
Models are built in Blender by a 3D modeller (or procedurally in three.js for the first draft), exported as .glb and displayed in the browser viewer.
All dimensions below are illustrative concept values chosen for the showcase. They are not engineering values. The architect confirms or changes them before any model is presented as a real project.
Every 3D page shows: "Concept visual. Not a construction design."
6.2 Viewer features
Orbit, pan and zoom, with touch support.
Preset camera views: aerial, entrance approach, interior, courtyard, night.
Hotspots: clickable points that open a short sourced note (for example: "Rammed earth wall: lift lines visible", "Deep eaves protect walls from rain").
Sun slider: time of day with real shadows for Mogadishu's latitude.
Cutaway toggle: shows a section through a wall with its layers.
Fullscreen; capture screenshot as PNG.
Loads in under 5 seconds on a mid-range phone on 4G (compressed glTF with Draco or Meshopt, textures under 2048 px).
6.3 Model 1: Meeting hall (illustrative)
Single-volume hall, about 30 m by 18 m internal, for around 300 seated guests.
Rammed earth perimeter walls in natural earth colours with visible lift lines (see 6.6).
Pilasters along the long walls.
Lightweight roof on timber or steel trusses with deep overhangs.
High-level openings for cross ventilation; shaded glazed entrance.
Pre-function foyer, stage end, service corridor, toilets.
Interior view: theatre seating, stage, daylight from clerestory openings.
6.4 Model 2: Single-storey hotel (illustrative)
OWNER CHANGE 2026-12-04: the hotel is now two storeys, with two floors of rooms (about 17 or more each) round the courtyard like a Spanish hacienda. The one-floor lines below are replaced by this. See docs/CHANGELOG.md.
One floor only, arranged around a central courtyard with a swimming pool and networking terrace (see 6.9).
About 24 guest rooms in wings, each room opening onto a shaded gallery facing the courtyard.
Reception and lobby at the entrance, restaurant facing the courtyard, kitchen and back-of-house to one side.
Rammed earth external and party walls in natural earth colours (see 6.6), deep eaves, timber screens, shaded walkways.
Covered walkway linking the hotel to the meeting hall.
Interior view of one guest room and its bathroom (see 6.7 and 6.8).
6.5 Model 3: Security perimeter wall (concept)
Purpose: show how a rammed earth campus can be secured in Somalia's security context.
Elements shown:
A continuous high perimeter wall in rammed earth (with an earth-fill or reinforced core as an option) around the hall and hotel, with natural earth colours on its exterior faces (see 6.6).
A standoff zone: open, landscaped space between the perimeter wall and the buildings, with no parking against the buildings.
A vehicle barrier line outside the wall (bollards, planters or raised berms) to stop vehicles reaching the wall at speed.
A controlled entrance: chicane approach, vehicle inspection bay, guard post, separate pedestrian gate.
Overlooking positions at corners.
Hotel and hall placed so that no guest room faces the public road directly.
Mandatory label on this page and in the model:
"Security concept only. The blast and vehicle-impact performance of this wall has not been designed, tested or certified. Any real perimeter must be designed by a qualified security and blast engineer and tested or certified against recognised standards."
The page may say:
Earth-filled barriers have a documented history of use for blast mitigation in military force protection, with citations.
Standoff distance is the main protective measure in recognised antiterrorism standards, with citations.
The page must not say:
that a rammed earth wall is blast-proof or blast-resistant
that it withstands a specific charge or vehicle
6.6 Exterior wall colour and finish (applies to all three models)
All exterior walls of the perimeter wall, the meeting hall and the hotel show natural rammed earth: unpainted and unrendered, with the colour of the earth itself.
Visual requirements:
Visible strata. Horizontal bands for each rammed lift, with slight tonal variation from band to band, as on real rammed earth walls.
Natural earth tones only. Ochres, sandy buffs, warm reds and browns. No paint, no render, no white or grey coating on exterior faces.
Material detail. Fine aggregate speckle, occasional small stones at the surface, softly rounded corners, and faint formwork joint lines.
Ageing. Very light weathering at the wall base and below the eaves for realism. No cracks or damage.
Consistency. One shared material (rammed_earth_exterior) used by all three models, so the campus reads as one family of buildings. Each building may use a slight shade variation of the same palette.
Lighting. Colours must be checked under the sun slider at morning, midday and late afternoon, because rammed earth changes tone noticeably with light angle.
Colour source:
The real colour of rammed earth comes from the soil used. Adding cement stabiliser usually makes it lighter and greyer.
The first models use an illustrative earth palette defined in /content/materials/rammed-earth-palette.json, labelled "illustrative".
Once soil from the actual site is available, photograph samples of rammed test blocks in daylight next to a colour reference card. Update the palette and textures to match those photos, and record the photo source in the palette file.
Texture production:
Build the texture as a seamless PBR set (base colour, normal, roughness) at 2048 px, with the strata scaled to a realistic lift height.
Preferred source: photographs of a real rammed earth test wall made with the site soil. Until then, a procedural texture or a licensed texture with its licence recorded.
Interiors may use the same natural finish or a light earth-based plaster; the architect decides room by room.
6.7 Interior finishes (hall, lobby, guest rooms)
Principle: natural, breathable, low-carbon materials that read as luxury through texture, light and craftsmanship, not through applied decoration.
Surface
 | Finish
 | Why
 | Feature walls (bed head wall, lobby, hall stage wall)
 | Exposed natural rammed earth with a clear breathable sealer
 | Same material as the exterior; shows the strata indoors
 | Other walls
 | Clay plaster in soft earth tones, trowelled smooth
 | Clay finishes absorb and release indoor moisture faster than concrete, lime plaster or gypsum (source: Moisture buffering study, PMC8911240)
 | Alternative for walls
 | Lime plaster or limewash
 | Breathable, mould-resistant; lime is kiln-fired, so use thin coats
 | Ceilings
 | Exposed timber or bamboo with natural oil finish
 | Warmth and acoustics
 | Floors
 | Honed local stone or polished earth-tone screed; timber in bedrooms
 | Durable, cool underfoot
 | Joinery
 | Solid local hardwood or certified timber, natural oil finish, woven or rattan inserts
 | Craft detail
 | Not used
 | Acrylic paint, vinyl, cement render on interior faces
 | Not breathable; conflicts with earth walls
 | Final selection and colours are confirmed by the architect.
6.8 Guest bathrooms (luxurious and minimalist)
Model each guest room bathroom as follows:
Walls in the wet zone: tadelakt (polished lime plaster made water-repellent with olive soap) in a warm stone tone, seamless, no grout lines. In showers it goes over a wet-area waterproof membrane, as tadelakt suppliers require.
Walls outside the wet zone: clay or lime plaster matching the bedroom.
Floor: honed natural stone, one continuous material into the shower. No tadelakt on floors, because suppliers advise it performs best on vertical surfaces.
Shower: walk-in, level threshold, linear floor drain, frameless glass panel, ceiling rain head plus hand shower, recessed tadelakt niche.
Vanity: floating slab in stone or tadelakt-finished, one vessel or integrated basin, wall-mounted mixer, concealed storage.
Light: skylight or high clerestory window for daylight and privacy; warm indirect LED strips in recesses at night.
Accents: one timber element (stool, shelf or mirror frame) and one plant.
Fittings: matte brushed brass or matte black, kept to the minimum number.
Water: low-flow fittings and dual-flush WC.
The 3D interior view of one guest room includes this bathroom.
6.9 Courtyard: pool and networking terrace
Swimming pool in the hotel courtyard, rectangular, with a natural stone deck and a shaded edge under trees or a timber pergola.
Protect the earth walls from water: no rammed earth wall directly on the pool edge. Keep a stone deck between pool and walls, give courtyard walls a stone or plastered plinth at the base, and drain the deck away from the walls.
Networking terrace beside the pool: a cluster of standing-height tables (illustrative height about 1.1 m) where guests can set down drinks, made of stone or solid timber, with some tables under shade.
A small poolside bar counter in rammed earth with a stone top.
Evening lighting: low bollard and underwater pool lighting; warm tones only.
Landscaping: shade trees, planted beds, and paths connecting the terrace, restaurant, gallery rooms and the walkway to the meeting hall.
6.10 Fruit planting along the perimeter wall
A continuous planted strip of fruit-bearing trees and shrubs along the inside of the perimeter wall.
Species shown in the model are chosen from fruits documented as grown in the Shabelle regions and Somalia: mango, lime, lemon, orange, grapefruit, guava, papaya, date palm and tamarind. A horticulturist confirms the final species list for the site.
Security rules (to be confirmed by the security engineer):
No tree within climbing reach of the wall, and no branch overhanging it. Low shrubs sit nearest the wall; trees are set further back.
Planting must not block guards' sight lines along the wall or into the standoff zone.
No planting against building faces where it would give cover.
Wall protection rules:
Irrigation is drip only and directed away from the wall base, because standing water and wet soil damage earth walls.
Tree roots kept clear of wall foundations; the setback distance is set by the engineer.
Outside the wall, the vehicle barrier line may use planters with low shrubs.
6.11 Campus view
A combined scene: perimeter wall with fruit planting inside it, standoff zone, entrance, meeting hall, hotel, courtyard with pool and terrace, parking outside the controlled area. This is the main showcase image for the Home page.
7. Why Rammed Earth page
Sections: thermal mass and comfort, local materials, embodied carbon compared with fired brick and concrete block, durability and heritage examples, appearance, and limitations (need for good soil, skilled crews, rain protection, engineering review). Every figure and claim carries a citation in /content/why/*.md. Unsourced claims are not published.
8. Folder structure
/src/pages            Astro pages
/src/components       React components (3D viewer, hotspots, step layout)
/content/guidelines   Step files (markdown)
/content/images       Step pictures with metadata files
/content/why          Sourced sections
/content/materials    Rammed earth palette and texture metadata
/public/models        .glb models (hall, hotel, perimeter, campus)
/archive              Code from earlier versions, not built
/docs                 SPEC.md, CHANGELOG.md
9. Milestones
#
 | Milestone
 | Done when
 | M0
 | Site shell: Astro set-up, earlier code archived, site map, styling, deploy preview
 | All pages load on a public preview URL on phone and desktop
 | M1
 | Guidelines framework: 14 step pages as drafts with sources, picture metadata, placeholders, draft banners
 | Every step shows sources; no image lacks credit and type metadata
 | M2
 | 3D viewer component, shared rammed earth exterior material, and a procedural draft of the meeting hall
 | Hall can be orbited, has hotspots, sun slider and cutaway; exterior walls show natural earth colours with visible strata; loads under 5 s on 4G
 | M3
 | Hotel model, courtyard pool and terrace, and covered link to hall
 | One-floor courtyard hotel with pool, standing tables, and interior room and bathroom views finished per 6.7 and 6.8
 | M4
 | Perimeter wall, fruit planting and campus scene
 | Campus shows wall, inside fruit planting following 6.10 rules, standoff zone, vehicle barriers and entrance; mandatory security label shown
 | M5
 | Why Rammed Earth page
 | Every claim cited
 | M6
 | Content review and real pictures
 | All steps reviewed and signed off; placeholders replaced by real photos or checked illustrations
 | M7
 | Optional: Blender-quality models replace procedural drafts
 | Final .glb models approved by Hassan
 | 10. Inputs Hassan supplies
Licensed engineer to review the guidelines and illustrations.
Purchased copies of the paid source documents.
A pilot wall or real project to photograph every step.
Architect confirmation of the illustrative dimensions in section 6.
Soil samples or test blocks from the site, photographed in daylight with a colour card, to set the final wall colours.
Horticulturist to confirm fruit species and planting setbacks.
A qualified security and blast engineer if the perimeter concept is to move beyond a visual.
Optional: a 3D modeller for Blender-quality final models.

> **Change note (2026-12-04, owner decision):** the labels "Concept visual. Not a construction design." and the security label (6.5) are shown in the notes section of each page, not as overlays on the 3D picture or video. Wording of the security label is unchanged.
