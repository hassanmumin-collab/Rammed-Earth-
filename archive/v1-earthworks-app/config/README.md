# /config

Versioned engineering, cost and carbon values. Rules (enforced by `@earthworks/core` config loader):

- Every value has `value, unit, source, reviewed_by, reviewed_on`.
- A non-null value MUST have a `source` (document name and clause). The loader rejects it otherwise.
- A null value MUST have a `todo`. Calculations that need it throw `MissingConfigError`.
- All files share one `config_version`.
- Keys are referenced as `<file>:<dotted.key>`, e.g. `program:hall.area_per_pax.theatre`.
- Nothing here has been filled in: all values await Engineer/Architect/Admin input (SPEC section 11).
