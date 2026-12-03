<!-- Extracted from EarthWorks_Product_Specification.docx (v1.0). Table formatting was flattened in extraction; the .docx remains the original. -->
Product Specification: Rammed Earth Hotel Builder (working name "EarthWorks")
Version 1.0. Owner: Hassan Mumin. Status: approved for build.
This file is the single source of truth for the product. Any AI coding assistant working in this repository must read this file in full before writing code, and must follow it over its own assumptions. Where this file is silent, ask before inventing.
0. Kickoff prompt (paste this into the coding assistant at the start of each session)
You are building EarthWorks, described in SPEC.md at the repository root. Read SPEC.md fully before doing anything. Work only on the milestone I name. Follow the tech stack, folder structure, data model and non-negotiable rules in SPEC.md exactly. Never hard-code engineering numbers (mix ratios, strengths, wall limits, spans, area ratios, cost rates, emission factors) in application code: they live only in versioned config files under /config, each with a source citation. If a required value is missing, create the config key with value null, a TODO, and fail the calculation with a clear error rather than guessing. Write unit tests for every calculation. When finished, list what you built, what tests pass, and what is still open.
1. What the product is
EarthWorks is an offline-capable web application (installable on phones as a Progressive Web App) with a WhatsApp channel. It helps a developer plan, design and build sustainable rammed earth hotels made of two building types:
Meeting and conference halls: large open-span rooms for events, plus breakout rooms.
Accommodation: guest rooms in modular wings, with support spaces.
It does four things:
Designs the hotel at concept stage: turns a brief into a space programme, generates layout options, checks them against rammed earth rules, and outputs dimensioned plans, 3D massing and concept renders.
Designs the earth mix from site soil test results and produces batch recipes in units a foreman understands.
Instructs foremen step by step, in Somali, Kiswahili or English, by text, pictures and voice, and records quality evidence from site.
Reports quantities, cost and embodied carbon for investors and lenders.
An AI assistant sits on top as a conversational layer. It does not invent technical values. It calls the calculation engines and explains their results.
1.1 What the product is not
It does not replace a licensed architect or structural engineer. Every design and every mix stays in Provisional status until a user with the Engineer role approves it.
It does not produce construction documents. All drawings are concept drawings and carry the watermark: CONCEPT ONLY. NOT FOR CONSTRUCTION UNTIL APPROVED BY A LICENSED ENGINEER.
It does not guess a mix without soil test data.
2. Users and roles
Role
 | Typical person
 | Device
 | Main tasks
 | Owner
 | Hotel investor
 | Laptop, phone
 | Enter brief, compare options, view cost and carbon
 | Architect
 | Design lead
 | Laptop
 | Edit layouts, run checks, export plans
 | Engineer
 | Licensed engineer (approver)
 | Laptop, phone
 | Enter soil tests, approve mixes and designs, review QA flags
 | Site Manager
 | Contractor lead
 | Phone
 | Assign daily tasks, review logs
 | Foreman
 | Site crew leader
 | Low-end Android phone, WhatsApp
 | Follow task cards, log photos and checks, raise problems
 | Admin
 | Hassan / C&E
 | Laptop
 | Manage users, config, translations
 | Access rules:
Only Engineer can change a mix or design status to Approved.
Foreman sees only Approved mixes and assigned tasks.
Every approval stores who approved it, when, and the config version in force.
3. Non-negotiable rules
No magic numbers. All engineering, cost and carbon values come from /config/*.yaml. Each value has value, unit, source (document name and clause), reviewed_by, reviewed_on. Code that needs a missing value throws MissingConfigError and the UI shows which key is missing.
Standards-driven. The rules config is built from the standards that the Engineer selects. Candidate references: NZS 4297, NZS 4298 and NZS 4299 (New Zealand earth buildings), ASTM E2392 (design of earthen wall systems), HB 195 Australian Earth Building Handbook, SAZS 724 (Zimbabwe rammed earth). Each project records which standard set it uses.
Provisional until approved. Mixes and designs have status draft | provisional | approved | superseded. Foreman mode cannot display a non-approved mix.
Test before trust. A mix moves from provisional to approved only after it has passing test cylinder results logged at the ages that config requires, plus Engineer approval.
AI is grounded. The AI assistant may only state technical numbers returned by engine tools. If no tool can answer, it says so and suggests contacting the Engineer.
Offline first. Foreman mode must work with no signal for at least a full working day and sync later without losing data.
Plain language. Foreman content uses short sentences, one action per step, a picture for every step, and local units (buckets, wheelbarrows, bags of cement).
SI units everywhere else (m, m², m³, kg, MPa, °C).
4. Tech stack
Use exactly this unless Hassan approves a change.
Layer
 | Choice
 | Language
 | TypeScript everywhere (strict mode)
 | Repo
 | pnpm monorepo
 | Front end
 | React 18 + Vite + Tailwind CSS + shadcn/ui
 | PWA / offline
 | vite-plugin-pwa (Workbox), Dexie.js on IndexedDB, background sync queue
 | i18n
 | i18next with en, so, sw locale files
 | 2D drawings
 | SVG generated from the design model
 | 3D massing
 | three.js via @react-three/fiber
 | CAD export
 | DXF via the dxf-writer npm package; IFC export is a later milestone
 | Optimisation
 | javascript-lp-solver for mix blending
 | Backend
 | Supabase (Postgres, Auth, Storage, Row Level Security, Edge Functions)
 | AI
 | Anthropic API with tool use, called from an Edge Function only. Model name comes from the env var AI_MODEL
 | WhatsApp
 | Meta WhatsApp Cloud API webhook in an Edge Function
 | Voice
 | Text-to-speech and speech-to-text through a provider adapter interface. Somali speech support must be tested before selection; do not assume it works
 | Tests
 | Vitest (unit), Playwright (end-to-end)
 | PDF reports
 | Generated server-side from HTML templates
 | Secrets live in .env files that are never committed. Provide .env.example.
5. Folder structure
/apps
  /web                 React PWA (all roles)
/packages
  /core                Shared types and data model (zod schemas)
  /mix-engine          Soil blending, stabiliser, water and batch calculations
  /design-engine       Space programme, layout generator, rule checks, SVG/DXF export
  /qa-engine           Test result evaluation, defect rules
  /cost-carbon         Quantities, cost and embodied carbon
  /ai-agent            Tool definitions and system prompt for the assistant
  /i18n                Locale files en/so/sw, foreman task content
/config
  standards/*.yaml     Wall rules, mix envelopes, test requirements per standard set
  program.yaml         Space planning ratios for halls and rooms
  costs.yaml           Unit rates per country
  carbon.yaml          Emission factors per material
  units.yaml           Local unit conversions (bucket, wheelbarrow, bag)
/supabase
  /migrations
  /functions           ai-chat, whatsapp-webhook, pdf-report
/docs
  SPEC.md (this file)
Each engine package is pure TypeScript with no UI or database code, so it can be unit tested in isolation and reused by the web app, the AI agent and the WhatsApp bot.
6. Data model (core entities)
Define as zod schemas in /packages/core and as Postgres tables.
Project: id, name, country, city, site_coordinates, climate_zone, seismic_zone, standard_set_id, config_version, status.
Site: project_id, plot_width_m, plot_depth_m, north_bearing_deg, setbacks_m, access_side, notes.
Brief: project_id, guest_rooms (list of {type, count}), halls (list of {name, capacity_pax, layout_style}), breakout_rooms_count, support_spaces (list), max_storeys, courtyard_required (bool), budget.
DesignOption: project_id, version, spaces[], walls[], openings[], roofs[], check_results[], scores{}, status, approved_by, approved_on.
Wall: id, start{x,y}, end{x,y}, height_m, thickness_m, type (rammed_earth | partition | other), storey.
Opening: wall_id, offset_m, width_m, height_m, sill_m, type (door | window), lintel_type.
SoilSource: project_id, name, location, sieve_results[] ({size_mm, pct_passing}), plasticity_index, linear_shrinkage_pct, natural_moisture_pct, loose_bulk_density_kg_m3, cost_per_m3, photos[].
ProctorTest: soil_blend_ref, omc_pct, mdd_kg_m3.
MixDesign: project_id, version, blend[] ({soil_source_id, proportion}), stabiliser{type, pct_by_dry_mass}, target_moisture_pct, batch_recipe{}, status, approved_by, approved_on, linked_tests[].
TestSpecimen: mix_design_id, cast_date, age_days, result_mpa, photo, tested_by.
Task: project_id, type, wall_id, assigned_to, date, status, checklist_results[], photos[], notes, gps, synced_at.
QAFlag: task_id, severity, description, raised_by, resolved_by, resolution.
AuditLog: every create, update and approval with user, timestamp and config_version.
7. Module specifications
7.1 Site and soil intake
Purpose: capture everything the engines need.
User stories:
As an Engineer, I enter site data and select the standard set for the project.
As an Engineer, I add one or more soil sources with sieve results, plasticity index, linear shrinkage and photos.
As a Foreman, I can be guided through simple field tests (jar sedimentation, ribbon test, drop test) with picture instructions and record results as photos and notes. These field tests inform but never replace lab results.
Acceptance criteria:
A soil source cannot be used by the mix engine until its required fields (from config) are complete.
The UI shows a completeness bar per soil source.
7.2 Mix designer (/packages/mix-engine)
Inputs: soil sources, target envelope from the project's standard set, Proctor results if available, stabiliser policy from config, mixer volume, local unit conversions.
Calculation steps:
Blend. Find proportions p_i ≥ 0 with Σp_i = 1 so that the blended grading lies inside the config grading envelope at every sieve size and the blended fines and plasticity fall within config limits. Solve as a linear programme. The objective is lowest material cost. Tie-break by closeness to envelope midpoint. If no feasible blend exists, return INFEASIBLE listing which constraints fail and what kind of material would fix it (coarser, finer, less clay).
Stabiliser. Choose stabiliser type and percentage by dry mass from the config table keyed by exposure class and wall type. Output a range and a starting value. Mark as provisional.
Water. Target moisture equals OMC from the Proctor test. If there is no Proctor test, the status cannot pass provisional and the foreman relies on the drop test card. Correct water added for the natural moisture of each stockpile.
Batch recipe. Convert to one mixer load using loose bulk densities, then to local units from units.yaml (for example: 6 wheelbarrows red soil, 3 wheelbarrows sand, 1 bag cement, about 40 litres water). Round to practical units and show the rounding error.
Quantities. Using the wall schedule from the design engine, compute total m³ of rammed earth, tonnes per material, number of cement bags and number of batches.
Outputs: MixDesign record, printable batch card (A5, pictorial), and a test plan stating how many cylinders to cast and at what ages, from config.
Acceptance criteria:
Unit tests cover: feasible blend, infeasible blend, missing Proctor, missing config value, unit conversion rounding.
Every output number shows its source (input data or config key) on hover.
7.3 Design studio (/packages/design-engine)
This module drives the hotel concept. It handles two building types with different rules.
Step A: Brief to space programme.
Halls: floor area = capacity_pax × area per person for the chosen layout style (theatre, classroom, banquet, boardroom, cabaret), from program.yaml. Add stage, pre-function foyer, storage, AV room, toilets and catering servery using ratios from config.
Accommodation: room areas per room type (standard, double, suite, accessible) from config, plus corridor or gallery, housekeeping, linen and staff areas.
Shared: reception, lobby, restaurant, kitchen, back-of-house, plant room, parking. All ratios come from config.
Output: a space programme table with gross and net areas. The Owner can edit it before layout generation.
Step B: Layout generation. Produce 3 options per brief using these typologies:
Courtyard: accommodation wings wrapping a shaded courtyard, halls as a separate block on the entrance side.
Linear: rooms in a single-loaded gallery wing for cross ventilation, halls at one end.
Cluster: groups of 4 to 8 rooms in pavilions around gardens, central conference pavilion.
Generator rules:
Separate the conference block from accommodation for acoustic privacy, linked by a covered walkway. Event guests reach the halls without passing guest rooms.
Guest rooms use a repeating structural module so that formwork can be reused. Module dimensions come from config and must be multiples of the formwork panel length.
Halls use rammed earth perimeter walls with a lightweight roof structure (timber or steel trusses). The clear span limit, pilaster or buttress spacing and bond beam requirements come from config. If a hall exceeds the span limit, the generator subdivides it or flags it for engineer design.
Respect plot dimensions, setbacks, north bearing and max storeys.
Favour cross ventilation, shading of openings and short service routes between kitchen and halls.
Step C: Rule checks. Run every wall and opening against the project's standard set. At minimum, the config defines and the engine checks:
wall height to thickness ratio
minimum wall thickness by wall type and storey
maximum opening width and minimum pier width between openings
minimum distance from openings to wall ends and corners
maximum unrestrained wall length before a return, pilaster or buttress is required
bond beam and lintel requirements
hall roof span limit
Each check returns pass | fail | needs_engineer, the rule key, the source clause and the measured value. Failed checks are drawn in red on the plan.
Step D: Scoring. Score each option 0 to 100 on: fit to plot, rammed earth wall volume (lower is cheaper), formwork reuse, cross ventilation, walking distance guest-room-to-hall and kitchen-to-hall, and number of failed checks. Show a comparison table. Weights live in config.
Step E: Outputs.
Dimensioned SVG floor plans per storey, with room names, areas and wall thicknesses.
Simple elevations and one section through a hall and one through a guest wing.
3D massing view in the browser with rammed earth walls shown in layered earth tones.
Wall schedule (length, height, thickness, volume) feeding the mix engine and cost module.
DXF export for the architect to continue in CAD.
Optional concept render: the app writes an image-generation prompt from the design (materials, massing, courtyard, climate) and the image is labelled "Concept render, illustrative only".
PDF concept pack combining all of the above, watermarked.
Acceptance criteria:
Given a sample brief (one 300-pax hall, two 40-pax breakout rooms, 60 guest rooms), the engine produces three options in under 10 seconds on a laptop, each with a full check report.
Editing a wall in the architect view re-runs checks within 1 second.
7.4 Foreman mode
Delivered in two forms: the PWA on phone, and a WhatsApp bot that shows the same task cards.
Task card library (content in /packages/i18n, one card per step, every step with a picture and an audio file):
Formwork set-up and plumb check
Stockpile and material check
Batch mixing using the approved batch card
Moisture check (drop test) with pass/fail pictures
Placing a lift (lift depth from config)
Ramming pattern and compaction check
Building up lifts and placing reinforcement, lintels or bond beam where the design requires
Formwork stripping (minimum time from config)
Curing and protection from rain and sun
Casting test cylinders and labelling them
End-of-day log
Behaviour:
Each card has a checklist. Some items require a photo before the step can be ticked.
A "Problem" button on every screen raises a QAFlag with photo and voice note, notifying the Site Manager and Engineer.
Works fully offline; syncs when signal returns; shows a sync status icon.
Large buttons, high contrast, readable in sunlight, usable with gloves.
Language switch on every screen. Audio plays for every step.
WhatsApp bot:
Foreman sends "today" and receives the day's tasks.
Foreman replies with a task number to receive the card as image plus voice note.
Foreman can send photos and voice notes that attach to the task.
Free-text questions go to the AI assistant under the grounding rules in section 8.
Acceptance criteria:
A full day of tasks completed in airplane mode syncs without data loss.
The bot cannot send a non-approved mix.
7.5 Quality assurance
Cylinder results are entered per specimen. The engine compares them to config acceptance criteria and updates mix status suggestions.
Rules flag: missing photos, moisture check fails, formwork stripped early, test results below target, cold joints between lifts left beyond the allowed time.
An Engineer dashboard lists open flags by severity and by wall.
7.6 Cost and carbon
Quantities come from the wall schedule and mix designs, plus roof, floor, openings and finishes from config allowances per m².
Costs use country-specific rates from costs.yaml.
Embodied carbon uses factors from carbon.yaml, each with a source. Compare against a baseline building of the same layout in concrete block and reinforced concrete frame.
Output: cost per guest room, cost per conference seat, total cost, tonnes CO₂e for the design and the baseline, and savings. The report states its assumptions and config version.
8. AI assistant
Location: /packages/ai-agent, called through the ai-chat Edge Function.
Tools the assistant can call (each wraps an engine function):
get_project_summary(project_id)
get_space_programme(project_id)
generate_layout_options(project_id)
run_design_checks(design_option_id)
calculate_mix(project_id)
get_batch_card(mix_design_id, language)
get_task_card(task_type, language)
log_qa_flag(task_id, description, severity)
get_cost_carbon(design_option_id)
System prompt rules (store in /packages/ai-agent/system-prompt.md):
Answer in the user's language (en, so, sw).
Never state a technical, cost or carbon number unless it came from a tool result in this conversation. Cite the config key or test record it came from.
If a user asks for something unsafe or outside approved designs (for example "can we skip curing" or "add more water, it is easier to ram"), explain the risk in plain words and raise a QA flag.
Foremen get short answers: at most 3 short sentences plus the relevant task card.
Owners and Architects get fuller explanations with the reasoning behind design choices.
Always remind that approval by the Engineer is required before construction.
9. Screens (web app)
Login and role-based home
Projects list and project dashboard (status of brief, design, mix, QA, cost)
Site and soil intake
Brief editor and space programme table
Design options comparison (plans, 3D, scores, checks)
Architect editor (move walls and openings, live checks)
Mix designer (inputs, blend chart against envelope, batch card preview, test plan)
Approvals queue (Engineer)
Foreman home (today's tasks, sync status, problem button)
Task card viewer
QA dashboard
Cost and carbon report
AI assistant panel (available on every screen)
Admin: users, config versions, translations
Visual style: warm earth palette (ochre, terracotta, sand, charcoal), clean sans-serif type, generous spacing. Drawings use architectural conventions: wall poché, dimension strings, north arrow, scale bar, title block.
10. Milestones and acceptance tests
Build in this order. Do not start a milestone until the previous one passes its tests.
#
 | Milestone
 | Done when
 | M0
 | Scaffolding: monorepo, Supabase, auth, roles, RLS, i18n, PWA shell, config loader with source validation
 | App installs on Android, works offline as a shell, role-based routing works, config loader rejects values without a source
 | M1
 | Site and soil intake, mix engine, batch card
 | All mix-engine unit tests pass; sample soil data produces a provisional mix and an A5 batch card in en, so and sw
 | M2
 | Foreman mode PWA with full task card library
 | Airplane-mode day test passes; photos and flags sync
 | M3
 | Design studio: programme, 3 typologies, rule checks, SVG plans, 3D massing, DXF
 | Sample brief test passes; DXF opens in a CAD program
 | M4
 | QA and approvals workflow
 | Mix cannot be approved without passing cylinder results; audit log complete
 | M5
 | Cost and carbon
 | Report generated for sample project with baseline comparison
 | M6
 | AI assistant and WhatsApp bot
 | Assistant refuses to give an ungrounded number in tests; WhatsApp flow works end to end in the Meta test environment
 | M7
 | PDF concept pack, IFC export, polish
 | Pilot-ready
 | 11. Inputs Hassan must supply before or during the build
These are open. The coding assistant must not fill them with guesses.
Choice of standard set(s) and the licensed engineer who will review /config/standards.
Values for every key in /config/standards/*.yaml, with clause references.
Space planning ratios in program.yaml (area per person by hall layout style, room sizes by type, support space ratios), confirmed by the architect.
Cost rates per country in costs.yaml (start with Somalia and Kenya).
Emission factors in carbon.yaml with sources.
Local unit volumes in units.yaml (the actual bucket and wheelbarrow sizes used on site).
Somali and Kiswahili translations of the task cards, reviewed by a native speaker with construction experience.
Photos or illustrations for each task card step.
A real sample brief for the first hotel and real soil test data from the first site.
Formwork panel dimensions the contractor will use.
12. Definition of done (every task)
TypeScript compiles with no errors in strict mode.
Unit tests written and passing for any new calculation.
No engineering, cost or carbon number appears in code outside /config.
All user-facing strings go through i18n.
Works offline where the module is used on site.
A short note added to /docs/CHANGELOG.md.
